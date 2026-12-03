"""Set up / update the Supabase project through the Management API (no Supabase CLI needed).

  python tools/deploy_supabase.py --ref <project-ref> --site https://<user>.github.io/<repo>/

Steps (all idempotent, safe to re-run):
  1. run supabase/schema.sql and supabase/seed_places.sql
  2. auth: anonymous sign-ins on, Site URL + redirect allow-list = the GitHub Pages URL
  3. write SUPABASE_URL + public anon key into js/config.js

Token: env SUPABASE_ACCESS_TOKEN or %LOCALAPPDATA%/SurauHidup/supabase_token.txt
(a personal access token from https://supabase.com/dashboard/account/tokens - never commit it).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = "https://api.supabase.com/v1"


def token() -> str:
    t = os.environ.get("SUPABASE_ACCESS_TOKEN")
    f = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "SurauHidup" / "supabase_token.txt"
    if not t and f.exists():
        t = f.read_text(encoding="utf-8").strip()
    if not t:
        sys.exit(f"No Supabase access token (set SUPABASE_ACCESS_TOKEN or create {f})")
    return t


def call(method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(
        API + path, method=method,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {token()}", "Content-Type": "application/json",
                 "User-Agent": "surau-hidup-deploy/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path} -> HTTP {e.code}: {e.read().decode(errors='replace')[:800]}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", required=True, help="project ref, e.g. ebbpwzcsbqbawsoxcvou")
    ap.add_argument("--site", required=True, help="public site URL (GitHub Pages)")
    ap.add_argument("--skip-sql", action="store_true")
    a = ap.parse_args()
    site = a.site.rstrip("/") + "/"

    p = call("GET", f"/projects/{a.ref}")
    print(f"project: {p.get('name')} ({p.get('region')}) status={p.get('status')}")
    if p.get("status") != "ACTIVE_HEALTHY":
        sys.exit("Project is not ACTIVE_HEALTHY yet (paused or still starting) - restore/wait in the dashboard and re-run.")

    if not a.skip_sql:
        for name in ("schema.sql", "seed_places.sql"):
            call("POST", f"/projects/{a.ref}/database/query",
                 {"query": (ROOT / "supabase" / name).read_text(encoding="utf-8")})
            print(f"ran supabase/{name}")
        n = call("POST", f"/projects/{a.ref}/database/query", {"query": "select count(*) as n from public.places"})
        print(f"places in database: {n[0]['n']}")

    call("PATCH", f"/projects/{a.ref}/config/auth", {
        "external_anonymous_users_enabled": True,
        "site_url": site,
        "uri_allow_list": f"{site}**,http://127.0.0.1:8080/**,http://localhost:8080/**",
    })
    print("auth: anonymous sign-ins on, site url =", site)

    keys = call("GET", f"/projects/{a.ref}/api-keys?reveal=true")
    anon = next((k["api_key"] for k in keys if k.get("name") == "anon"), None) or \
        next((k["api_key"] for k in keys if k.get("type") == "publishable"), None)
    if not anon:
        sys.exit("Could not find the anon/publishable key")
    cfg = ROOT / "js" / "config.js"
    s = cfg.read_text(encoding="utf-8")
    s = re.sub(r"SUPABASE_URL: '[^']*'", f"SUPABASE_URL: 'https://{a.ref}.supabase.co'", s)
    s = re.sub(r"SUPABASE_ANON_KEY: '[^']*'", f"SUPABASE_ANON_KEY: '{anon}'", s)
    cfg.write_text(s, encoding="utf-8", newline="\n")
    print("js/config.js updated (public anon key - safe to publish)")


if __name__ == "__main__":
    main()
