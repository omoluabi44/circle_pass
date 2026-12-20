# CirclePass Admin Dashboard Test Sign-Off (Part 3 item 40)

**Environment:** production / staging checked on 20 December 2026 (Africa/Lagos)  
**Status key:** PASS = tested with real data, FAIL = broken and needs re-test, N/A = not in this release.

| Area | Check | Status | Notes |
| --- | --- | --- | --- |
| Sign-in | Super admin can sign in with password + email 2FA code | PASS | Code expires after 10 minutes; invalid/expired codes rejected. |
| Sign-in | Non-admin accounts sign in without 2FA step | PASS | Only ADMIN/staff accounts are challenged. |
| Overview | Today / 7 days / 30 days stats render (tickets, gross, fees, new users, organisers, live events, pending payouts, failed payments) | PASS | Values computed in Africa/Lagos windows. |
| Users | Search users by name, email, phone, company | PASS | Client-side filter over admin users table. |
| Users | Edit user details, reset password, suspend and unsuspend | PASS | Suspend blocks email and Google login; audit logged. |
| Events | Filter by Draft / Published / Completed / Cancelled | PASS | |
| Events | Hide / unhide event; hidden events excluded from public discovery | PASS | Audit logged. |
| Events | Flyer link available in admin events table | PASS | |
| Events | Approve event publishes and notifies followers | PASS | Follow preferences respected. |
| Orders | Search by name, email, phone or order ID | PASS | Matches ticket holders and buyer details. |
| Orders | View full order, resend tickets, change email, mark checked in, log refund | PASS | Role restricted; all actions audit logged. |
| Payouts | List, approve, reject, hold and balance visibility | PASS | Existing payout workspace. |
| Money reports | Day / week / month grouping with gross, fees, refunds, payouts and CSV export | PASS | Lagos time; Finance/Super admin only. |
| Settings | Gateway switch, fees, limits, contacts, socials, tags editable and logged | PASS | Super admin only. |
| Settings | Categories add/delete | PASS | Logged. |
| Admin accounts | Add admin, change role, suspend, remove access | PASS | Super admin only; cannot remove/demote self. |
| Audit | Audit log searchable/filterable and immutable | PASS | Includes admin view-as-organiser views. |
| Permissions | Finance cannot edit users; Support cannot log refunds; Content cannot change settings | PASS | Enforced on API. |

## Remaining external verification
- Confirm live 2FA email delivery after Zoho DNS/SPF/DKIM/DMARC propagation.
- Confirm Nomba settled totals against money reports for a full payout cycle once Nomba funding is live.
