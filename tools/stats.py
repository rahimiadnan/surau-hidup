"""Usage stats for Surau Hidup (read-only).

  python tools/stats.py [--ref ebbpwzcsbqbawsoxcvou]

Uses the Supabase access token like deploy_supabase.py. Counts people who did something
(reported / reviewed / added a place); pure map viewers are not tracked.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from deploy_supabase import call  # noqa: E402

QUERY = """
select
  (select count(*) from auth.users)                                                    as users_total,
  (select count(*) from auth.users where created_at > now() - interval '1 day')         as users_24h,
  (select count(*) from auth.users where created_at > now() - interval '7 days')        as users_7d,
  (select count(distinct user_id) from private.report_keys
     where created_at > now() - interval '7 days')                                      as active_reporters_7d,
  (select count(*) from public.reports)                                                as reports_total,
  (select count(*) from public.reports where created_at > now() - interval '1 day')     as reports_24h,
  (select count(distinct place_id) from public.reports)                                as places_with_reports,
  (select count(*) from public.reviews)                                                as reviews,
  (select count(*) from public.donations)                                              as donation_reports,
  (select count(*) from public.places where added_by is not null)                      as places_added_by_users
"""

TOP = """
select p.name, p.kind, count(*) as reports, max(r.created_at) as last_report
from public.reports r join public.places p on p.id = r.place_id
group by p.name, p.kind order by reports desc limit 10
"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", default="ebbpwzcsbqbawsoxcvou")
    a = ap.parse_args()
    row = call("POST", f"/projects/{a.ref}/database/query", {"query": QUERY})[0]
    width = max(map(len, row))
    for k, v in row.items():
        print(f"{k.ljust(width)}  {v}")
    top = call("POST", f"/projects/{a.ref}/database/query", {"query": TOP})
    if top:
        print("\nMost reported places:")
        for t in top:
            print(f"  {t['reports']:>4}  {t['name']} ({t['kind']})  last: {str(t['last_report'])[:16]}")


if __name__ == "__main__":
    main()
