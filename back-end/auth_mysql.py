"""MariaDB authentication storage. Schema changes run only through auth_migrate.py."""
import os
from contextlib import contextmanager
import pymysql
import db


def connect(*, migration=False):
    options = dict(host=db.DB_HOST, port=db.DB_PORT, database=db.DB_NAME,
                   user=db.DB_USER if migration else os.environ['AUTH_DB_USER'],
                   password=db.DB_PASSWORD if migration else os.environ['AUTH_DB_PASSWORD'],
                   charset='utf8mb4', cursorclass=pymysql.cursors.DictCursor,
                   autocommit=False, connect_timeout=5, read_timeout=10, write_timeout=10)
    if os.getenv('DB_SSL_CA'):
        options.update(ssl_ca=os.environ['DB_SSL_CA'], ssl_verify_cert=True, ssl_verify_identity=True)
    return pymysql.connect(**options)


class Row(dict):
    def __getitem__(self, key):
        return list(self.values())[key] if isinstance(key, int) else super().__getitem__(key)


class Result:
    def __init__(self, cursor):
        self.rows = [Row(r) for r in cursor.fetchall()] if cursor.description else []
        self.lastrowid = cursor.lastrowid
    def fetchone(self): return self.rows[0] if self.rows else None
    def fetchall(self): return self.rows
    def __iter__(self): return iter(self.rows)


class Connection:
    def __init__(self, raw): self.raw = raw
    def execute(self, sql, values=()):
        with self.raw.cursor() as cursor:
            if sql.upper() == 'BEGIN IMMEDIATE':
                # Serialize account administration/login throttles across API workers.
                self.raw.begin()
                cursor.execute('SELECT id FROM auth_mutex WHERE id=1 FOR UPDATE')
            else:
                cursor.execute(sql.replace('?', '%s'), values)
            return Result(cursor)
    def commit(self): self.raw.commit()
    def rollback(self): self.raw.rollback()


@contextmanager
def store():
    raw = connect()
    try:
        yield Connection(raw)
        raw.commit()
    except Exception:
        raw.rollback()
        raise
    finally:
        raw.close()
