# LIFE SORTED LIVE - FREE Cloudflare version

Same A+ rules: buyer code + Etsy email, private planner per buyer, 3-device limit,
admin create/reissue/revoke, wrong email/code blocked, rate limit.
Buyer data lives in Cloudflare D1 (free plan), not in a file that can be wiped.

## Put it live (one time)
1. Make a free Cloudflare account with your own email. Never share the password.
2. Install Node.js, then in this folder run: npm install -g wrangler
3. Run: wrangler login   (opens Cloudflare in your browser, you approve it)
4. Run: wrangler deploy
   Cloudflare creates the D1 database automatically on first deploy.
5. Run: wrangler secret put ADMIN_KEY
   Type a long secret only you know (16+ characters). This is your admin key.
6. Run: wrangler deploy again
   It gives you your live web address, like https://life-sorted-live.YOURNAME.workers.dev

## Test before selling
- Open YOUR-ADDRESS/admin, enter admin key + your own email, create a code.
- Open YOUR-ADDRESS, sign in with that email + code. Planner should open.
- Add a test event, close it, reopen. It should still be there.
- Try a wrong code: it must be blocked.

## Selling
- Buyer pays on Etsy only.
- In /admin, create a code for the buyer Etsy email.
- Send the code to that email. One code = one private planner.
- Reissue keeps their data and signs old sessions out. Revoke switches access off.

## Free limits to watch
Cloudflare free: 100,000 requests/day, D1 5 GB total, 500 MB per database.
If sales grow past free limits, upgrade then. Sales should cover it by then.
