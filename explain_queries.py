"""Profile the actual SELECTs issued by the benchmark routes, read-only."""
import json
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.database import engine, get_session
from app.main import app
from benchmark import PATHS


def profile():
    plans = {}
    with engine.connect() as conn, conn.begin(), TestClient(app) as client:
        conn.exec_driver_sql("SET TRANSACTION READ ONLY")
        statements = []

        def capture(_conn, _cursor, sql, params, _context, _many):
            if sql.lstrip().upper().startswith("SELECT"):
                statements.append((sql, params))

        def session():
            with Session(conn) as db:
                yield db

        app.dependency_overrides[get_session] = session
        try:
            for path in PATHS:
                statements.clear()
                event.listen(conn, "before_cursor_execute", capture)
                try:
                    response = client.get(path)
                    if not response.raise_for_status().json()["count"]:
                        raise ValueError(f"No data for {path}")
                finally:
                    event.remove(conn, "before_cursor_execute", capture)
                plans[path] = [
                    conn.exec_driver_sql("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + sql, params).scalar_one()[0]
                    for sql, params in statements
                ]
        finally:
            del app.dependency_overrides[get_session]
    return plans


if __name__ == "__main__":
    print(json.dumps(profile(), indent=2))
