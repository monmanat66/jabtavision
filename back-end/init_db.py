"""Explicit bootstrap only. The API never creates or alters tables at startup."""
from pathlib import Path
from db import connection

if __name__ == '__main__':
    sql = Path(__file__).with_name('schema.sql').read_text()
    with connection() as conn, conn.cursor() as cursor:
        for statement in sql.split(';'):
            if statement.strip():
                cursor.execute(statement)
    print('Schema bootstrap completed. Existing tables were not altered; verify their columns against schema.sql.')
