#!/usr/bin/env python3
"""
Inspector e importador seguro de bases de datos para sqlmigrator Studio.
Soporta:
  - Inspección directa de archivos SQLite (.db, .sqlite, .sqlite3).
  - Importación segura de esquemas y datos desde archivos .sql (sin ejecutar comandos peligrosos).
"""
from __future__ import annotations

import json
import re
import sqlite3
import sys
from pathlib import Path
from typing import Any

SAFE_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_$]*$")


def clean_ident(raw: str) -> str:
    stripped = raw.strip()
    if "." in stripped:
        stripped = stripped.split(".")[-1].strip()
    stripped = stripped.strip('[]"').strip("`").strip()
    if not SAFE_IDENT_RE.match(stripped):
        # Fallback seguro preservando alfanuméricos
        normalized = re.sub(r"[^A-Za-z0-9_]", "_", stripped)
        if not normalized or normalized[0].isdigit():
            normalized = f"col_{normalized}"
        return normalized
    return stripped


def map_sql_type_to_sqlite(raw_type: str) -> str:
    low = raw_type.lower()
    if any(tok in low for tok in ("int", "serial", "bit", "bool")):
        return "INTEGER"
    if any(tok in low for tok in ("real", "float", "double", "dec", "num", "money")):
        return "REAL"
    return "TEXT"


def split_top_level(text: str, sep: str = ",") -> list[str]:
    parts: list[str] = []
    buf: list[str] = []
    depth = 0
    in_single = False
    in_double = False
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == "'" and not in_double:
            if in_single and i + 1 < len(text) and text[i + 1] == "'":
                buf.append("''")
                i += 2
                continue
            in_single = not in_single
            buf.append(ch)
        elif ch == '"' and not in_single:
            in_double = not in_double
            buf.append(ch)
        elif not in_single and not in_double:
            if ch == "(":
                depth += 1
            elif ch == ")" and depth > 0:
                depth -= 1
            elif ch == sep and depth == 0:
                part = "".join(buf).strip()
                if part:
                    parts.append(part)
                buf.clear()
                i += 1
                continue
            buf.append(ch)
        else:
            buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        parts.append(tail)
    return parts


def strip_sql_comments(sql_text: str) -> str:
    # Elimina comentarios fuera de comillas simples de forma conservadora
    out = re.sub(r"/\*[\s\S]*?\*/", " ", sql_text)
    lines = []
    for line in out.splitlines():
        if line.lstrip().startswith("--") or line.strip().upper() == "GO":
            continue
        lines.append(line)
    return "\n".join(lines)


def parse_literal(token: str) -> Any:
    t = token.strip()
    if not t or t.upper() == "NULL":
        return None
    if t.upper() == "TRUE":
        return 1
    if t.upper() == "FALSE":
        return 0
    if t.startswith("'") and t.endswith("'") and len(t) >= 2:
        return t[1:-1].replace("''", "'")
    if t.upper().startswith("N'") and t.endswith("'") and len(t) >= 3:
        return t[2:-1].replace("''", "'")
    if re.match(r"^-?\d+$", t):
        return int(t)
    if re.match(r"^-?\d+\.\d+$", t):
        return float(t)
    return t.strip('"')


def import_sql_dump_safely(sql_text: str, db_path: Path) -> dict[str, Any]:
    """
    Analiza únicamente sentencias CREATE TABLE e INSERT INTO de un archivo .sql
    y reconstruye la base SQLite usando consultas parametrizadas.
    """
    cleaned = strip_sql_comments(sql_text)
    if db_path.exists():
        db_path.unlink()

    create_re = re.compile(
        r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_.\[\]\"`]+)\s*\(",
        re.IGNORECASE,
    )
    insert_re = re.compile(
        r"INSERT\s+(?:INTO\s+)?([A-Za-z0-9_.\[\]\"`]+)\s*(?:\(([^)]*)\))?\s*VALUES\s*",
        re.IGNORECASE,
    )

    created_tables: dict[str, list[str]] = {}
    inserted_rows = 0

    with sqlite3.connect(db_path) as conn:
        pos = 0
        while pos < len(cleaned):
            cm = create_re.search(cleaned, pos)
            im = insert_re.search(cleaned, pos)
            if not cm and not im:
                break

            if cm and (not im or cm.start() < im.start()):
                tbl_name = clean_ident(cm.group(1))
                # Buscar paréntesis de cierre balanceado
                idx = cm.end()
                depth = 1
                in_sq = False
                while idx < len(cleaned) and depth > 0:
                    ch = cleaned[idx]
                    if ch == "'":
                        in_sq = not in_sq
                    elif not in_sq:
                        if ch == "(":
                            depth += 1
                        elif ch == ")":
                            depth -= 1
                    idx += 1
                body = cleaned[cm.end() : idx - 1]
                items = split_top_level(body, ",")

                col_defs: list[str] = []
                col_names: list[str] = []
                pk_cols: list[str] = []

                for item in items:
                    upper = item.upper().lstrip()
                    if upper.startswith(("CONSTRAINT ", "FOREIGN KEY", "UNIQUE", "CHECK", "KEY ", "INDEX ")):
                        pk_match = re.search(r"PRIMARY\s+KEY\s*\(([^)]+)\)", item, re.IGNORECASE)
                        if pk_match:
                            pk_cols = [clean_ident(c) for c in pk_match.group(1).split(",")]
                        continue
                    if upper.startswith("PRIMARY KEY"):
                        pk_match = re.search(r"PRIMARY\s+KEY\s*\(([^)]+)\)", item, re.IGNORECASE)
                        if pk_match:
                            pk_cols = [clean_ident(c) for c in pk_match.group(1).split(",")]
                        continue

                    col_match = re.match(r"^([A-Za-z0-9_\[\]\"`]+)\s+([A-Za-z0-9_]+(?:\s*\([^)]*\))?)(.*)$", item, re.IGNORECASE)
                    if not col_match:
                        continue
                    cname = clean_ident(col_match.group(1))
                    ctype = map_sql_type_to_sqlite(col_match.group(2))
                    rest = col_match.group(3).upper()
                    if "PRIMARY KEY" in rest and cname not in pk_cols:
                        pk_cols.append(cname)
                    col_names.append(cname)
                    col_defs.append(f"{cname} {ctype}")

                if col_defs:
                    if pk_cols:
                        valid_pks = [c for c in pk_cols if c in col_names]
                        if valid_pks:
                            col_defs.append(f"PRIMARY KEY ({', '.join(valid_pks)})")
                    conn.execute(f"DROP TABLE IF EXISTS {tbl_name}")
                    conn.execute(f"CREATE TABLE {tbl_name} ({', '.join(col_defs)})")
                    created_tables[tbl_name] = col_names
                pos = idx
            elif im:
                tbl_name = clean_ident(im.group(1))
                explicit_cols = (
                    [clean_ident(c) for c in im.group(2).split(",") if c.strip()]
                    if im.group(2)
                    else created_tables.get(tbl_name, [])
                )
                # Consumir uno o varios grupos (...), (...) hasta ';' o fin de sentencia
                idx = im.end()
                tuples_found: list[list[Any]] = []
                while idx < len(cleaned):
                    while idx < len(cleaned) and cleaned[idx] in " \t\r\n,":
                        idx += 1
                    if idx >= len(cleaned) or cleaned[idx] != "(":
                        break
                    idx += 1
                    start_t = idx
                    depth = 1
                    in_sq = False
                    while idx < len(cleaned) and depth > 0:
                        ch = cleaned[idx]
                        if ch == "'":
                            if in_sq and idx + 1 < len(cleaned) and cleaned[idx + 1] == "'":
                                idx += 2
                                continue
                            in_sq = not in_sq
                        elif not in_sq:
                            if ch == "(":
                                depth += 1
                            elif ch == ")":
                                depth -= 1
                        idx += 1
                    tuple_body = cleaned[start_t : idx - 1]
                    raw_vals = split_top_level(tuple_body, ",")
                    tuples_found.append([parse_literal(v) for v in raw_vals])
                    while idx < len(cleaned) and cleaned[idx] in " \t\r\n":
                        idx += 1
                    if idx < len(cleaned) and cleaned[idx] == ",":
                        idx += 1
                        continue
                    break

                if tbl_name in created_tables and tuples_found:
                    target_cols = explicit_cols if explicit_cols else created_tables[tbl_name]
                    col_list = ", ".join(target_cols)
                    placeholders = ", ".join("?" for _ in target_cols)
                    for row_vals in tuples_found:
                        if len(row_vals) == len(target_cols):
                            conn.execute(
                                f"INSERT OR IGNORE INTO {tbl_name} ({col_list}) VALUES ({placeholders})",
                                row_vals,
                            )
                            inserted_rows += 1
                pos = max(idx, im.end() + 1)

        conn.commit()

    return {
        "tablesImported": len(created_tables),
        "rowsImported": inserted_rows,
    }


def inspect_sqlite_file(db_path: Path) -> dict[str, Any]:
    if not db_path.exists():
        return {"exists": False, "tables": []}

    tables: list[dict[str, Any]] = []
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as conn:
        conn.row_factory = sqlite3.Row
        table_rows = conn.execute(
            "SELECT name FROM sqlite_master "
            "WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' "
            "ORDER BY name"
        ).fetchall()

        for trow in table_rows:
            tname = str(trow[0])
            quoted = '"' + tname.replace('"', '""') + '"'
            col_rows = conn.execute(f"PRAGMA table_info({quoted})").fetchall()
            columns = [
                {
                    "name": str(c["name"]),
                    "type": str(c["type"] or "TEXT"),
                    "notNull": bool(c["notnull"]),
                    "primaryKey": bool(c["pk"]),
                }
                for c in col_rows
            ]
            row_count = int(conn.execute(f"SELECT COUNT(*) FROM {quoted}").fetchone()[0])
            sample_rows = [
                dict(r)
                for r in conn.execute(f"SELECT * FROM {quoted} LIMIT 3").fetchall()
            ]
            tables.append(
                {
                    "name": tname,
                    "rowCount": row_count,
                    "columns": columns,
                    "sampleRows": sample_rows,
                }
            )

    return {"exists": True, "tables": tables}


def main() -> None:
    try:
        payload = json.loads(sys.stdin.read())
        action = payload.get("action", "inspect")
        db_path = Path(payload["dbPath"]).resolve()

        if action == "import_sql":
            sql_text = str(payload.get("sqlText") or "")
            summary = import_sql_dump_safely(sql_text, db_path)
            schema = inspect_sqlite_file(db_path)
            sys.stdout.write(
                json.dumps({"ok": True, "importSummary": summary, "schema": schema}, ensure_ascii=False)
            )
            return

        if action == "inspect":
            schema = inspect_sqlite_file(db_path)
            sys.stdout.write(json.dumps({"ok": True, "schema": schema}, ensure_ascii=False))
            return

        raise ValueError(f"Acción no soportada: {action}")
    except Exception as exc:
        sys.stdout.write(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
