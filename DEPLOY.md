# DataPilot on Render Free

One free Python web service hosts the frontend, Node gateway and private FastAPI process. No paid disk, Docker or external AI subscription is required. Render can spin the service down after 15 minutes of inactivity. The next visit may take about a minute to start. Keep usage within the free allowances. If asked to upgrade or pay, stop.

## Set up Atlas manually

1. In [MongoDB Atlas](https://cloud.mongodb.com/) select a project and create a **Free (M0)** cluster or use a suitable existing free cluster. Avoid Flex and Dedicated. No AI client access is needed.
2. Under Database Access, add a password user named datapilot_app. Assign the built-in readWrite role for the datapilot database only. Save the generated password in a password manager.
3. Choose Connect → Drivers → Node.js. Copy the connection string. Replace the password placeholder with the URL-encoded password and put datapilot between the hostname slash and the question mark. Keep the supplied query options. Do not paste this URI into chat or GitHub.
4. In Render open the pending DataPilot Blueprint from main, or start a Blueprint from render.yaml if one does not exist. Verify one Free service, no disk and no paid resources. In the secure environment form enter MONGODB_URI and a long random SIGNUP_CODE. JWT_SECRET is generated automatically. Use a new signup code unrelated to the database password.
5. Once the service exists, open Connect → Outbound on Render. Add the listed IP ranges to the Atlas project IP access list. Do not allow all IPs. If the first deployment timed out, redeploy after the network rule takes effect. Never enable paid overages.
6. Open the HTTPS URL and create an account with the invitation code. Upload datasets/multi/orders.csv and rates.csv, select orders first and join on hour. Check for four matches. Open Workspace and ask for the distribution of rider_cost_per_order. The mean should be 48. Sign out and verify a different user has an empty dashboard.

## Optional Gemini

The default uses offline planning, TF-IDF retrieval and template reports. Some complex questions require a model. To enable Gemini only if you have a free, unbilled project, set GEMINI_API_KEY and LLM_MODEL together in the private Render environment. Use a model available on that project's free tier. Confirm the execution log shows a model plan. Questions, dataset metadata, results and source filenames may be sent to the provider. Use synthetic data for demonstrations.

## Limits and operations

- Originals and combined CSVs are saved as private binary fields in MongoDB. The local upload directory is a temporary cache. Uploaded tables and combined results are limited to 2 MB and 100,000 cells each. A combination accepts at most eight files and 200,000 total input cells. XLSX archives have an 8 MB expanded size limit. Remove unused datasets and reports to conserve Atlas space.
- One Python worker processes one analysis at a time. Large models and charts may still exceed free memory. Automatic deployments are off. Manually redeploy reviewed updates.
- Invitation-only signup. Eight-hour secure HTTP-only cookies. Signing out invalidates all sessions on that account. The app does not verify email or provide password resets. Rate limits reset on restart. Do not expose FastAPI directly.
- The Windows launcher retains local single-user operation and the 50 MB limit. Run npm ci in backend when upgrading manually. The hosted settings do not automatically transfer your local files.

## Integration checks

Use a disposable MongoDB database with the hosted launcher. Set TEST_MONGO_URI to that database, DATAPILOT_FREE=1 and TEST_FREE_RESTORE=1. Run node backend/tests/accounts.mjs with the same PORT, UPLOAD_DIR and SIGNUP_CODE. This creates test accounts and removes temporary copies of test files to check restoration. Leave Gemini unset for offline tests.
