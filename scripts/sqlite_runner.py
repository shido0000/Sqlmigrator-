#!/usr/bin/env python3
"""
Motor local de ejecución SQLite para sqlmigrator Studio.
Recibe una solicitud JSON por stdin, valida identificadores de forma estricta,
ejecuta migraciones reales (Extract -> Transform -> Load -> Validate) sobre
bases SQLite aisladas en un directorio temporal confinado y devuelve JSON por stdout.
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SAFE_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_$]*$")
SAFE_MAP_NAME_RE = re.compile(r"^[A-Za-z0-9_]+$")
FORBIDDEN_SQL_RE = re.compile(
    r"(;|--|\b(DROP|DELETE|ALTER|ATTACH|DETACH|PRAGMA|INSERT|UPDATE|REPLACE|CREATE|VACUUM|LOAD_EXTENSION)\b)",
    re.IGNORECASE,
)

DEFAULT_NS = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"
TRUE_TOKENS = {"1", "true", "yes", "y", "t", "si", "sí"}
FALSE_TOKENS = {"0", "false", "no", "n", "f", ""}


def safe_ident(name: str) -> str:
    parts = [p.strip() for p in name.split(".")]
    if not parts or not all(SAFE_IDENT_RE.match(p) for p in parts):
        raise ValueError(f"Identificador SQL inválido: '{name}'.")
    # En SQLite para el sandbox plano usamos el nombre de tabla sin prefijo de esquema (p. ej. dbo.Usuarios -> Usuarios)
    return parts[-1]


def safe_table_expr(name: str) -> str:
    return safe_ident(name)


def validate_read_clause(expr: str, kind: str) -> str:
    cleaned = expr.strip()
    if FORBIDDEN_SQL_RE.search(cleaned):
        raise ValueError(f"La expresión '{kind}' contiene palabras clave no permitidas en lectura.")
    return cleaned


def normalize_query_for_sqlite(query: str) -> str:
    cleaned = validate_read_clause(query, "source_query")
    # Elimina prefijos de esquema SQL Server tipo dbo.Tabla -> Tabla para ejecución en sandbox SQLite
    cleaned = re.sub(r"\bdbo\.", "", cleaned, flags=re.IGNORECASE)
    return cleaned


def normalize_where_for_sqlite(where_expr: str) -> str:
    cleaned = validate_read_clause(where_expr, "where")
    return re.sub(r"\bdbo\.", "", cleaned, flags=re.IGNORECASE)


def apply_transform(
    val: Any,
    col: dict[str, Any],
    default_ns: uuid.UUID,
    id_maps_cfg: dict[str, dict[str, Any]],
    dst_conn: sqlite3.Connection,
) -> Any:
    tr = col.get("transform")
    if not tr:
        return val
    params = col.get("map") or {}

    if tr == "lower":
        return None if val is None else str(val).lower()
    if tr == "upper":
        return None if val is None else str(val).upper()
    if tr == "trim":
        return None if val is None else str(val).strip()
    if tr == "int":
        return None if val is None or val == "" else int(val)
    if tr == "str":
        return None if val is None else str(val)
    if tr == "bool":
        if val is None:
            return None
        if isinstance(val, bool):
            return 1 if val else 0
        if isinstance(val, (int, float)):
            return 1 if val != 0 else 0
        tok = str(val).strip().lower()
        if tok in TRUE_TOKENS:
            return 1
        if tok in FALSE_TOKENS:
            return 0
        raise ValueError(f"No se puede convertir '{val}' a booleano.")
    if tr == "default":
        return params.get("value") if val is None or val == "" else val
    if tr == "now":
        if params.get("preserve_if_set") and val is not None and val != "":
            return val
        return datetime.now(timezone.utc).isoformat()
    if tr == "mask":
        if val is None:
            return None
        s = str(val)
        return "*" * len(s) if len(s) <= 4 else f"{s[:2]}{'*' * (len(s) - 4)}{s[-2:]}"
    if tr == "enum_map":
        mapping = params.get("map") or {}
        if val in mapping:
            return mapping[val]
        if val is not None and str(val) in mapping:
            return mapping[str(val)]
        return params.get("default")
    if tr == "uuid5":
        if val is None or val == "":
            return None
        ns_str = params.get("namespace")
        ns = uuid.UUID(ns_str) if ns_str else default_ns
        prefix = params.get("prefix")
        payload = f"{prefix}:{val}" if prefix else str(val)
        return str(uuid.uuid5(ns, payload))
    if tr == "id_from_map":
        if val is None or val == "":
            return None
        map_name = str(params.get("map_name") or "").strip()
        if not map_name or not SAFE_MAP_NAME_RE.match(map_name):
            raise ValueError(f"map_name inválido en id_from_map: '{map_name}'.")
        tbl = f"id_map_{map_name}"
        dst_conn.execute(
            f"CREATE TABLE IF NOT EXISTS {tbl} ("
            "source_id TEXT PRIMARY KEY, target_id TEXT NOT NULL, created_at TEXT NOT NULL)"
        )
        src_key = str(val)
        cur = dst_conn.execute(f"SELECT target_id FROM {tbl} WHERE source_id = ?", (src_key,))
        found = cur.fetchone()
        if found:
            return found[0]
        mcfg = id_maps_cfg.get(map_name) or {}
        strategy = mcfg.get("strategy", "uuid5")
        ns_str = mcfg.get("namespace")
        ns = uuid.UUID(ns_str) if ns_str else default_ns
        target_id = (
            str(uuid.uuid5(ns, f"{map_name}:{src_key}"))
            if strategy == "uuid5"
            else str(uuid.uuid4())
        )
        dst_conn.execute(
            f"INSERT INTO {tbl} (source_id, target_id, created_at) VALUES (?, ?, ?)",
            (src_key, target_id, datetime.now(timezone.utc).isoformat()),
        )
        return target_id

    raise ValueError(f"Transformación desconocida: '{tr}'.")


def infer_sqlite_type(col_name: str, is_source: bool = False) -> str:
    low = col_name.lower()
    if is_source and (low == "id" or low.endswith("_id") or low.endswith("id")):
        return "INTEGER"
    if "total" in low or "amount" in low or "precio" in low or "price" in low:
        return "REAL"
    if "status" in low or "estado" in low or "eliminado" in low:
        return "INTEGER"
    return "TEXT"


def sample_seed_value(col_name: str, row_idx: int) -> Any:
    low = col_name.lower()
    if low == "eliminado":
        return 1 if row_idx == 4 else 0
    if low == "id":
        return row_idx + 1
    if low == "clienteid":
        return (row_idx % 3) + 1
    if low == "usuarioid" or low == "user_id":
        return (row_idx % 4) + 1
    if "customer_id" in low:
        return (row_idx % 3) + 101
    if "email" in low:
        emails = [
            "  ANA.LOPEZ@EMPRESA.COM ",
            "  CARLOS.RUIZ@EMPRESA.COM ",
            "  SOFIA.GIL@EMPRESA.COM ",
            "  MARCOS.VEGA@EMPRESA.COM ",
            "  ELENA.SOTO@EMPRESA.COM ",
            "  DIEGO.MORA@EMPRESA.COM ",
        ]
        return emails[row_idx % len(emails)]
    if "nombre" in low or "name" in low:
        names = [
            "  Ana López  ",
            "  Carlos Ruiz  ",
            "  Sofía Gil  ",
            "  Marcos Vega  ",
            "  Elena Soto  ",
            "  Diego Mora  ",
        ]
        return names[row_idx % len(names)]
    if "tel" in low or "phone" in low:
        phones = ["600123456", "611234567", "622345678", "633456789", "644567890", "655678901"]
        return phones[row_idx % len(phones)]
    if "rol" in low or "role" in low:
        return ["A", "U", "S", "X", "U", "A"][row_idx % 6]
    if "activ" in low:
        return ["1", "1", "0", "1", "1", "0"][row_idx % 6]
    if "total" in low or "amount" in low:
        return round(120.5 + row_idx * 47.25, 2)
    if low == "status" or low == "estado":
        # Si parece texto en pedidos_por_estado, alterna entre estados textuales después
        return [1, 2, 3, 1, 3, 2][row_idx % 6]
    if "updated" in low or "creado" in low or "date" in low or "fecha" in low:
        return f"2026-12-2{min(row_idx + 1, 9)}T10:15:00"
    return f"valor_{row_idx + 1}"


def ensure_source_seeded(
    src_conn: sqlite3.Connection,
    config: dict[str, Any],
    append_new_rows: bool = False,
) -> list[str]:
    logs: list[str] = []
    # Recolectar columnas necesarias por tabla origen
    table_cols: dict[str, list[str]] = {}
    uses_clientes_join = False
    status_uses_strings = False

    for t in config.get("tables", []):
        src_tbl = safe_table_expr(t["source"])
        cols = table_cols.setdefault(src_tbl, [])
        if t.get("source_query"):
            q = t["source_query"]
            if re.search(r"\bclientes\b", q, re.IGNORECASE):
                uses_clientes_join = True
            for ref_col in re.findall(r"\bp\.([A-Za-z_][A-Za-z0-9_]*)", q):
                if ref_col not in cols:
                    cols.append(ref_col)
            for ref_col in re.findall(r"\b(Id|UsuarioId|ClienteId|Total|CreadoEn|Eliminado|Status)\b", q):
                if ref_col not in cols and src_tbl.lower() == "pedidos":
                    cols.append(ref_col)
        else:
            for c in t.get("columns", []):
                sc = c.get("source")
                if sc:
                    sc_clean = safe_ident(sc)
                    if sc_clean not in cols:
                        cols.append(sc_clean)
        wm = t.get("watermark_column")
        if wm:
            wm_clean = safe_ident(wm)
            if wm_clean not in cols:
                cols.append(wm_clean)
        if t.get("where"):
            for m in re.findall(r"\b([A-Za-z_][A-Za-z0-9_]*)\s*=", t["where"]):
                if m not in cols and m.lower() not in {"and", "or"}:
                    cols.append(m)
        for d in t.get("destinations") or []:
            dw = d.get("where") or ""
            if "'pending'" in dw or "'completed'" in dw:
                status_uses_strings = True
            for m in re.findall(r"\b([A-Za-z_][A-Za-z0-9_]*)\s*(?:IN|=)", dw, re.IGNORECASE):
                if m not in cols and m.lower() not in {"and", "or"}:
                    cols.append(m)

    if uses_clientes_join and "Clientes" not in table_cols:
        table_cols["Clientes"] = ["Id", "Nombre", "Email"]

    for tbl_name, cols in table_cols.items():
        if not cols:
            cols = ["Id", "Nombre"]
        # Verificar si la tabla ya existe (insensible a mayúsculas)
        exists = src_conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND LOWER(name) = LOWER(?)",
            (tbl_name,),
        ).fetchone()
        if not exists:
            defs = []
            for c in cols:
                ctype = infer_sqlite_type(c, is_source=True)
                if status_uses_strings and c.lower() == "status":
                    ctype = "TEXT"
                pk = " PRIMARY KEY" if c.lower() == "id" else ""
                defs.append(f"{c} {ctype}{pk}")
            src_conn.execute(f"CREATE TABLE {tbl_name} ({', '.join(defs)})")
            row_count = 4 if tbl_name.lower() == "clientes" else 5
            placeholders = ", ".join("?" for _ in cols)
            col_list = ", ".join(cols)
            for i in range(row_count):
                vals = []
                for c in cols:
                    if status_uses_strings and c.lower() == "status":
                        vals.append(["pending", "processing", "completed", "cancelled", "pending"][i % 5])
                    else:
                        vals.append(sample_seed_value(c, i))
                src_conn.execute(f"INSERT INTO {tbl_name} ({col_list}) VALUES ({placeholders})", vals)
            logs.append(f"Tabla origen '{tbl_name}' preparada con {row_count} registros de ejemplo.")
        elif append_new_rows and tbl_name.lower() != "clientes":
            actual_tbl = str(exists[0])
            existing_count = int(src_conn.execute(f"SELECT COUNT(*) FROM {actual_tbl}").fetchone()[0])
            col_list = ", ".join(cols)
            placeholders = ", ".join("?" for _ in cols)
            new_rows = 2
            for offset in range(new_rows):
                idx = existing_count + offset
                vals = []
                for c in cols:
                    low = c.lower()
                    if low == "id":
                        vals.append(idx + 1)
                    elif status_uses_strings and low == "status":
                        vals.append(["pending", "completed"][offset % 2])
                    elif "updated" in low or "creado" in low or "date" in low or "fecha" in low:
                        vals.append(datetime.now(timezone.utc).replace(microsecond=0).isoformat())
                    else:
                        vals.append(sample_seed_value(c, idx))
                src_conn.execute(
                    f"INSERT OR IGNORE INTO {actual_tbl} ({col_list}) VALUES ({placeholders})", vals
                )
            logs.append(f"Se agregaron {new_rows} registros nuevos a origen '{actual_tbl}' para probar carga incremental.")

    src_conn.commit()
    return logs


def has_conflict_target(dst_conn: sqlite3.Connection, dest_name: str, keys: list[str]) -> bool:
    if not keys:
        return False
    target_set = {k.lower() for k in keys}
    pk_cols = {
        str(row["name"]).lower()
        for row in dst_conn.execute(f"PRAGMA table_info({dest_name})").fetchall()
        if row["pk"]
    }
    if pk_cols == target_set:
        return True
    for idx in dst_conn.execute(f"PRAGMA index_list({dest_name})").fetchall():
        if idx["unique"]:
            idx_name = str(idx["name"]).replace('"', '""')
            idx_cols = {
                str(ic["name"]).lower()
                for ic in dst_conn.execute(f'PRAGMA index_info("{idx_name}")').fetchall()
            }
            if idx_cols == target_set:
                return True
    return False


def ensure_dest_table(dst_conn: sqlite3.Connection, dest_name: str, columns: list[dict[str, Any]], keys: list[str]) -> None:
    safe_dest = safe_table_expr(dest_name)
    existing = dst_conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND LOWER(name) = LOWER(?)",
        (safe_dest,),
    ).fetchone()
    if existing:
        return

    defs: list[str] = []
    seen: set[str] = set()
    for c in columns:
        target = safe_ident(c["target"])
        if target.lower() in seen:
            continue
        seen.add(target.lower())
        ctype = infer_sqlite_type(target, is_source=False)
        if c.get("transform") in {"int", "bool"}:
            ctype = "INTEGER"
        if c.get("transform") in {"str", "lower", "upper", "trim", "mask", "uuid5", "id_from_map", "now", "default"}:
            ctype = "TEXT"
        defs.append(f"{target} {ctype}")

    if keys:
        valid_keys = [safe_ident(k) for k in keys if safe_ident(k).lower() in seen]
        if valid_keys:
            defs.append(f"PRIMARY KEY ({', '.join(valid_keys)})")

    dst_conn.execute(f"CREATE TABLE IF NOT EXISTS {safe_dest} ({', '.join(defs)})")


def run_sqlite_migration(payload: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    config = payload["config"]
    run_dir = Path(payload["runDir"]).resolve()
    append_new_rows = bool(payload.get("appendNewRows", False))

    if not run_dir.exists() or not run_dir.is_dir():
        raise ValueError("Directorio temporal de ejecución no válido.")

    options = config.get("options") or {}
    mode = options.get("mode", "one_shot")
    if mode == "sync":
        raise NotImplementedError(
            "El modo 'sync' (CDC) está reservado para una versión futura y no está implementado."
        )

    batch_size = max(1, int(options.get("batch_size", 5000)))
    default_ns = uuid.UUID(options.get("uuid5_namespace") or DEFAULT_NS)
    id_maps_cfg = {m["name"]: m for m in (config.get("id_maps") or [])}

    src_db = run_dir / "source.db"
    dst_db = run_dir / "destination.db"

    logs: list[str] = []
    reports: list[dict[str, Any]] = []
    validation: list[dict[str, Any]] = []
    table_previews: dict[str, list[dict[str, Any]]] = {}

    with sqlite3.connect(src_db) as src_conn, sqlite3.connect(dst_db) as dst_conn:
        src_conn.row_factory = sqlite3.Row
        dst_conn.row_factory = sqlite3.Row

        logs.extend(ensure_source_seeded(src_conn, config, append_new_rows=append_new_rows))

        if options.get("disable_constraints", True):
            dst_conn.execute("PRAGMA foreign_keys = OFF")
            logs.append("Constraints deshabilitadas temporalmente (PRAGMA foreign_keys = OFF).")

        if mode == "incremental":
            dst_conn.execute(
                "CREATE TABLE IF NOT EXISTS _migration_watermarks ("
                "table_name TEXT PRIMARY KEY, last_value TEXT, updated_at TEXT NOT NULL)"
            )

        try:
            for t in config.get("tables", []):
                t_mode = t.get("mode", "merge")
                targets = (
                    t.get("destinations") or []
                    if t_mode == "split"
                    else [{"name": t.get("destination"), "where": None}]
                )
                for dest in targets:
                    step_start = time.perf_counter()
                    dest_name = safe_table_expr(dest["name"])
                    src_name = safe_table_expr(t["source"])
                    cols = t.get("columns") or []
                    keys = [safe_ident(k) for k in (t.get("key") or [])]
                    on_conflict = t.get("on_conflict", "upsert")
                    wm_col = safe_ident(t["watermark_column"]) if t.get("watermark_column") else None

                    ensure_dest_table(dst_conn, dest_name, cols, keys)

                    clauses: list[str] = []
                    if t.get("where"):
                        clauses.append(f"({normalize_where_for_sqlite(t['where'])})")
                    if dest.get("where"):
                        clauses.append(f"({normalize_where_for_sqlite(dest['where'])})")

                    last_wm: str | None = None
                    if mode == "incremental" and wm_col:
                        found_wm = dst_conn.execute(
                            "SELECT last_value FROM _migration_watermarks WHERE table_name = ?",
                            (dest_name,),
                        ).fetchone()
                        if found_wm and found_wm[0] is not None:
                            last_wm = str(found_wm[0])

                    params: list[Any] = []
                    extract_clauses = list(clauses)
                    if mode == "incremental" and wm_col and last_wm is not None:
                        extract_clauses.append(f"{wm_col} > ?")
                        params.append(last_wm)

                    if t.get("source_query"):
                        base_sql = normalize_query_for_sqlite(t["source_query"])
                        extract_sql = f"SELECT * FROM ({base_sql}) _sm_src"
                    else:
                        select_cols: list[str] = []
                        seen_s: set[str] = set()
                        for c in cols:
                            if c.get("source"):
                                sc = safe_ident(c["source"])
                                if sc.lower() not in seen_s:
                                    select_cols.append(sc)
                                    seen_s.add(sc.lower())
                        if wm_col and wm_col.lower() not in seen_s:
                            select_cols.append(wm_col)
                        extract_sql = f"SELECT {', '.join(select_cols)} FROM {src_name}"

                    if extract_clauses:
                        extract_sql += f" WHERE {' AND '.join(extract_clauses)}"
                    if mode == "incremental" and wm_col:
                        extract_sql += f" ORDER BY {wm_col} ASC"

                    rows = src_conn.execute(extract_sql, params).fetchall()
                    target_cols = [safe_ident(c["target"]) for c in cols]
                    col_list = ", ".join(target_cols)
                    placeholders = ", ".join("?" for _ in target_cols)

                    key_low = {k.lower() for k in keys}
                    update_cols = [tc for tc in target_cols if tc.lower() not in key_low]
                    can_upsert = has_conflict_target(dst_conn, dest_name, keys)

                    if on_conflict == "insert" or not keys or not can_upsert:
                        if keys and on_conflict != "insert" and not can_upsert:
                            logs.append(
                                f"Aviso: '{dest_name}' no tiene PK/UNIQUE sobre {keys}; se ejecuta INSERT plano."
                            )
                        insert_sql = f"INSERT INTO {dest_name} ({col_list}) VALUES ({placeholders})"
                    elif on_conflict == "ignore" or not update_cols:
                        insert_sql = (
                            f"INSERT INTO {dest_name} ({col_list}) VALUES ({placeholders}) "
                            f"ON CONFLICT ({', '.join(keys)}) DO NOTHING"
                        )
                    else:
                        sets = ", ".join(f"{uc} = excluded.{uc}" for uc in update_cols)
                        insert_sql = (
                            f"INSERT INTO {dest_name} ({col_list}) VALUES ({placeholders}) "
                            f"ON CONFLICT ({', '.join(keys)}) DO UPDATE SET {sets}"
                        )

                    max_wm: Any = None
                    batch_vals: list[tuple[Any, ...]] = []
                    rows_loaded = 0

                    for r in rows:
                        row_dict = dict(r)
                        lower_map = {k.lower(): v for k, v in row_dict.items()}
                        if wm_col:
                            wm_val = lower_map.get(wm_col.lower())
                            if wm_val is not None and (max_wm is None or str(wm_val) > str(max_wm)):
                                max_wm = wm_val
                        mapped = []
                        for c in cols:
                            sc = c.get("source")
                            if sc is None:
                                raw_val = None
                            else:
                                sc_clean = safe_ident(sc)
                                raw_val = row_dict.get(sc_clean, lower_map.get(sc_clean.lower()))
                            mapped.append(apply_transform(raw_val, c, default_ns, id_maps_cfg, dst_conn))
                        batch_vals.append(tuple(mapped))
                        if len(batch_vals) >= batch_size:
                            dst_conn.executemany(insert_sql, batch_vals)
                            rows_loaded += len(batch_vals)
                            batch_vals.clear()

                    if batch_vals:
                        dst_conn.executemany(insert_sql, batch_vals)
                        rows_loaded += len(batch_vals)

                    if mode == "incremental" and wm_col and max_wm is not None:
                        dst_conn.execute(
                            "INSERT INTO _migration_watermarks (table_name, last_value, updated_at) "
                            "VALUES (?, ?, ?) "
                            "ON CONFLICT (table_name) DO UPDATE SET "
                            "last_value = excluded.last_value, updated_at = excluded.updated_at",
                            (dest_name, str(max_wm), datetime.now(timezone.utc).isoformat()),
                        )

                    dst_conn.commit()
                    elapsed_ms = round((time.perf_counter() - step_start) * 1000, 1)
                    reports.append(
                        {
                            "table": dest_name,
                            "sourceTable": src_name,
                            "mode": t_mode,
                            "strategy": on_conflict,
                            "rowsLoaded": rows_loaded,
                            "durationMs": elapsed_ms,
                            "watermark": str(max_wm) if max_wm is not None else last_wm,
                        }
                    )
                    logs.append(
                        f"Cargada tabla '{dest_name}' ({rows_loaded} filas, estrategia {on_conflict}, {elapsed_ms} ms)."
                    )

                    # Validación real SELECT COUNT(*) origen vs destino
                    if t.get("source_query"):
                        cnt_src_sql = f"SELECT COUNT(*) FROM ({normalize_query_for_sqlite(t['source_query'])}) _sm_cnt"
                    else:
                        cnt_src_sql = f"SELECT COUNT(*) FROM {src_name}"
                    if clauses:
                        cnt_src_sql += f" WHERE {' AND '.join(clauses)}"

                    src_count = int(src_conn.execute(cnt_src_sql).fetchone()[0])
                    dst_count = int(dst_conn.execute(f"SELECT COUNT(*) FROM {dest_name}").fetchone()[0])
                    status = "OK" if src_count == dst_count else "MISMATCH"
                    validation.append(
                        {
                            "table": dest_name,
                            "sourceCount": src_count,
                            "destCount": dst_count,
                            "status": status,
                        }
                    )

                    preview_rows = [
                        dict(row)
                        for row in dst_conn.execute(f"SELECT * FROM {dest_name} LIMIT 12").fetchall()
                    ]
                    table_previews[dest_name] = preview_rows
        finally:
            if options.get("disable_constraints", True):
                dst_conn.execute("PRAGMA foreign_keys = ON")
                logs.append("Constraints rehabilitadas (PRAGMA foreign_keys = ON).")

        # Incluir tablas id_map_* reales generadas en destino
        id_map_tables = [
            row[0]
            for row in dst_conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'id_map_%' ORDER BY name"
            ).fetchall()
        ]
        for mt in id_map_tables:
            table_previews[mt] = [
                dict(row)
                for row in dst_conn.execute(f"SELECT * FROM {mt} LIMIT 12").fetchall()
            ]

    total_ms = round((time.perf_counter() - t0) * 1000, 1)
    return {
        "ok": True,
        "engine": "sqlite-local",
        "durationMs": total_ms,
        "reports": reports,
        "validation": validation,
        "tablePreviews": table_previews,
        "logs": logs,
    }


def main() -> None:
    try:
        payload = json.loads(sys.stdin.read())
        result = run_sqlite_migration(payload)
        sys.stdout.write(json.dumps(result, ensure_ascii=False))
    except Exception as exc:
        sys.stdout.write(
            json.dumps(
                {
                    "ok": False,
                    "error": str(exc),
                },
                ensure_ascii=False,
            )
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
