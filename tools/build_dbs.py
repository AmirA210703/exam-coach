"""Build the browser-sized practice databases from the course materials.

Usage: python tools/build_dbs.py <materials dir> <output dir>

Two of the course databases are too large to load in a browser tab
(movies.db is 69 MB, pcards.db is 94 MB), so this script writes reduced
copies that keep the exact table and column names:

* movies_practice.db - movies with at least MIN_VOTES IMDb votes, plus every
  person, star, director and rating row that belongs to those movies.
* pcards_practice.db - every transaction of a deterministic ~10% sample of
  cardholders (all years), so per-person audit tests still behave the same.

Chinook and songs are small and are copied unchanged. Each database is also
written gzip-compressed for the site to download.
"""
import gzip
import os
import shutil
import sqlite3
import sys
import zlib

MIN_VOTES = 25000
CARDHOLDER_BUCKETS = 10  # keep 1 cardholder in 10


def fresh(path):
    if os.path.exists(path):
        os.remove(path)
    return sqlite3.connect(path)


def build_movies(src, dst):
    out = fresh(dst)
    out.execute("ATTACH DATABASE ? AS src", (src,))
    out.executescript(
        """
        CREATE TABLE movies (id INTEGER, title TEXT NOT NULL, year NUMERIC, PRIMARY KEY(id));
        CREATE TABLE stars (movie_id INTEGER NOT NULL, person_id INTEGER NOT NULL,
            FOREIGN KEY(movie_id) REFERENCES movies(id), FOREIGN KEY(person_id) REFERENCES people(id));
        CREATE TABLE directors (movie_id INTEGER NOT NULL, person_id INTEGER NOT NULL,
            FOREIGN KEY(movie_id) REFERENCES movies(id), FOREIGN KEY(person_id) REFERENCES people(id));
        CREATE TABLE ratings (movie_id INTEGER NOT NULL, rating REAL NOT NULL, votes INTEGER NOT NULL,
            FOREIGN KEY(movie_id) REFERENCES movies(id));
        CREATE TABLE people (id INTEGER, name TEXT NOT NULL, birth NUMERIC, PRIMARY KEY(id));
        """
    )
    out.execute(
        "INSERT INTO movies SELECT m.* FROM src.movies m JOIN src.ratings r ON r.movie_id = m.id WHERE r.votes >= ?",
        (MIN_VOTES,),
    )
    out.execute("INSERT INTO ratings SELECT * FROM src.ratings WHERE movie_id IN (SELECT id FROM movies)")
    out.execute("INSERT INTO stars SELECT * FROM src.stars WHERE movie_id IN (SELECT id FROM movies)")
    out.execute("INSERT INTO directors SELECT * FROM src.directors WHERE movie_id IN (SELECT id FROM movies)")
    out.execute(
        "INSERT INTO people SELECT * FROM src.people WHERE id IN "
        "(SELECT person_id FROM stars UNION SELECT person_id FROM directors)"
    )
    out.commit()
    out.execute("DETACH DATABASE src")
    out.execute("VACUUM")
    out.close()


def build_pcards(src, dst):
    s = sqlite3.connect(src)
    names = [r[0] for r in s.execute("SELECT DISTINCT FullName FROM pcards")]
    keep = [n for n in names if zlib.crc32((n or "").encode("utf-8")) % CARDHOLDER_BUCKETS == 0]
    schema = s.execute("SELECT sql FROM sqlite_master WHERE name = 'pcards'").fetchone()[0]
    s.close()
    out = fresh(dst)
    out.execute(schema)
    out.execute("CREATE TEMP TABLE keep (name TEXT PRIMARY KEY)")
    out.executemany("INSERT OR IGNORE INTO keep VALUES (?)", [(n,) for n in keep])
    out.execute("ATTACH DATABASE ? AS src", (src,))
    out.execute("INSERT INTO pcards SELECT p.* FROM src.pcards p WHERE p.FullName IN (SELECT name FROM keep) ORDER BY p.ID")
    out.commit()
    out.execute("DETACH DATABASE src")
    out.execute("VACUUM")
    out.close()


def gz(path):
    with open(path, "rb") as f, gzip.GzipFile(path + ".gz", "wb", compresslevel=9, mtime=0) as g:
        shutil.copyfileobj(f, g)
    return os.path.getsize(path + ".gz")


def main():
    materials, outdir = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    sql1 = os.path.join(materials, "2. SQL part 1", "Assignments")
    targets = {
        "chinook.db": os.path.join(sql1, "pwc assignment", "Chinook_Sqlite.sqlite"),
        "songs.db": os.path.join(sql1, "cs50 assignment", "songs", "songs.db"),
    }
    for name, src in targets.items():
        shutil.copyfile(src, os.path.join(outdir, name))
    build_movies(os.path.join(sql1, "cs50 assignment", "movies", "movies.db"), os.path.join(outdir, "movies_practice.db"))
    build_pcards(
        os.path.join(materials, "2. SQL part 2", "Pcards Assignment", "pcards.db"),
        os.path.join(outdir, "pcards_practice.db"),
    )
    for name in ["chinook.db", "songs.db", "movies_practice.db", "pcards_practice.db"]:
        p = os.path.join(outdir, name)
        c = sqlite3.connect(p)
        counts = {
            t: c.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0]
            for (t,) in c.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        c.close()
        print(f"{name}: {os.path.getsize(p):,} bytes, gz {gz(p):,} bytes, rows {counts}")


if __name__ == "__main__":
    main()
