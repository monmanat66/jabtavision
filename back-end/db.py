import os
from contextlib import contextmanager
from pathlib import Path

import pymysql
from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name('.env'))

DB_HOST = os.getenv('DB_HOST', '100.118.200.55')
DB_PORT = int(os.getenv('DB_PORT', '3306'))
DB_NAME = os.getenv('DB_NAME', 'vehicle_ai')
DB_USER = os.getenv('DB_USER', 'dbeaver')
DB_PASSWORD = os.getenv('DB_PASSWORD', '')
DB_CHARSET = os.getenv('DB_CHARSET', 'utf8mb4')


@contextmanager
def connection():
    conn = pymysql.connect(
        host=DB_HOST, port=DB_PORT, database=DB_NAME, user=DB_USER,
        password=DB_PASSWORD, charset=DB_CHARSET,
        cursorclass=pymysql.cursors.DictCursor, autocommit=False,
        connect_timeout=5, read_timeout=10, write_timeout=10,
        init_command="SET time_zone = '+00:00'",
    )
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
