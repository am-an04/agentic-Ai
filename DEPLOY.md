# Deploy a private DataPilot demo

The supplied Render Blueprint uses one paid Standard service and a 5 GB persistent disk. Check pricing in the dashboard before confirming. No Docker, Ollama, Vercel or local Windows environment variables are required. The frontend and API share one HTTPS origin. Node serves the compiled React application and forwards analysis to FastAPI on loopback. Both processes read the same upload directory.

## Setup

1. Create a dedicated MongoDB Atlas database user with read and write access only to a fresh database named datapilot. Copy its application connection string and specify /datapilot before the query string. URL-encode any special characters in the password. Keep the URI private.
2. In [Render](https://dashboard.render.com/) start a new Blueprint from the GitHub repository. Select the branch containing this file and the root render.yaml. Review the service, region and disk. If deploying from main, merge the deployment branch first.
3. Enter the four values below in Render. Keep secrets out of Git, logs and frontend variables. The Blueprint generates JWT_SECRET automatically.
4. After reviewing the paid resources, apply the Blueprint. When the service appears, open Connect → Outbound. Add the displayed outbound ranges to the Atlas project IP access list. If the first connection timed out, redeploy after the network rule takes effect.
5. Open the resulting HTTPS URL. Select Create an account and use your invitation code. Do not share the database password, signing secret or Gemini key with demo users.
6. Upload datasets/multi/orders.csv and datasets/multi/rates.csv together. Join on hour with orders first. Verify four matches. Ask for the sum of rider_cost_per_order by city. Expect Pune 100 and Delhi 92. Check that the plan and report indicate model use. A successful /health response alone does not verify your Gemini credentials.
7. Sign out, create a second test account, and verify its dashboard starts empty. After a restart, sign back in to the first account and confirm that its upload still opens.

| Setting | Value to supply |
|---|---|
| MONGODB_URI | Dedicated Atlas connection string |
| GEMINI_API_KEY | Server key from [Google AI Studio](https://aistudio.google.com/apikey) |
| LLM_MODEL | A text model available to your key that supports structured output |
| SIGNUP_CODE | A long random invitation code shared only with trusted testers |

## Operation and limits

- Keep one instance and one Python worker. Uploads are stored under /var/data/uploads. Account, dataset and report records live in Atlas. Back up both together. Replacing the disk or changing the mount path can disconnect files from saved records.
- Sessions use an eight-hour HTTP-only secure cookie. Signing out invalidates all sessions for that account. Changing the invitation code limits future registrations. There is no email verification, self-service password reset or per-user disk quota. Keep registration private and monitor disk space.
- Limits are 15 account attempts per IP per 15 minutes, 150 API requests per IP per minute, and 40 combined uploads, merges, analysis starts, approvals and benchmarks per user per hour. In-memory counters reset on restart. One analysis can call Gemini several times. Configure provider quotas and monitor usage.
- Use public or synthetic data. Analysis can send questions, schema, statistics and findings to Gemini. Do not expose port 8000 or point a public deployment at the local unauthenticated gateway.
- Automatic deployments are off. Deploy reviewed updates manually. Review logs for MongoDB connection failures, missing settings or application errors. Never paste secrets in support requests.

## Local use and testing

The Windows launcher retains the original single-user workflow. Existing local records are never assigned to a new hosted account. For a local login test use a fresh database, set DATAPILOT_AUTH=1, JWT_SECRET (at least 32 random bytes) and SIGNUP_CODE in the gateway environment and restart. Run npm ci in backend when upgrading an existing installation manually.

For integration checks run node backend/tests/accounts.mjs against a disposable local instance with authentication enabled. Supply the same PORT and SIGNUP_CODE. Set TEST_MONGO_URI to that disposable database to include session isolation checks. The test creates temporary accounts and does not use Gemini.
