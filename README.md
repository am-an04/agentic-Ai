# DataPilot

[Open the workspace](https://datapilot-qh2c.onrender.com/) · [Architecture](#architecture) · [Verification](#verification)

Upload a table, define unfamiliar fields and ask a question. DataPilot retrieves relevant context, plans tool calls, runs computations on your data and links findings to evidence. The workspace also supports predictive benchmarking, model approval and report export.

## Try the hosted demo

Sign-in is required. Use a public or synthetic table with columns such as `hour` and `cost`. Ask which hour has the highest average cost, then compare the answer with the supporting calculations. For prediction tasks, open Model Lab and choose a target column. The free service may take a moment to start.

See [Deploy on Render](DEPLOY.md) for invitation-based accounts, isolated workspaces, MongoDB Atlas, persistent uploads and Gemini configuration. The demo uses Render Free and a manually configured Atlas Free database.

## Windows quick start with Gemini

1. Use Python 3.12 with the Windows py launcher, Node.js 22 or 24 with npm, and MongoDB running locally on port 27017. An internet connection is required. Extract the ZIP to a fresh writable folder.
2. Create a Gemini API key at https://aistudio.google.com/apikey and check the project's quota and billing settings.
3. Double-click start-gemini.bat. The first launch installs dependencies and builds the gateway. Paste the key at the hidden prompt and press Enter. The launcher passes it to the Python service for this session. It does not write it to disk. Keep the window open. Press Ctrl+C to stop.
4. Open http://127.0.0.1:3000 and upload datasets/workshop.json. Ask **Average turnaround_min by bench**. North averages 22.67 minutes and South averages 20.67. Check the plan and report labels for LLM use. A fallback label means a model step did not complete successfully. Check your key, quota and model availability.
5. The default model is gemini-helium. Set DATAPILOT_GEMINI_MODEL before starting for another supported text model. No Docker, Ollama or model downloads are needed. This mode uses local TF-IDF retrieval over field descriptions and notes, plus local methodology guidance. Gemini handles planning, reflection, report synthesis and claim review. A single analysis can make multiple API requests.

Use synthetic or public examples. Questions, schema details, notes, statistics and tool outputs can be sent to Google. Keep credentials out of chat, screenshots and version control. Never put the key in the frontend. The API connection is not verified until you run a successful model-backed analysis.

The remaining instructions cover alternative modes. Skip the Docker sections for Gemini.

## Alternative local AI with Docker

On Windows, start Docker Desktop and double-click **start-agent.bat** in the extracted project folder. Alternatively, run the following from that folder.

```sh
docker compose -f compose.yaml -f compose.agent.yaml up --build -d
```

Open http://127.0.0.1:3000 after startup. First launch downloads the application dependencies, Ollama, Qwen 2.5 3B and nomic-embed-text, which require internet and several gigabytes of free space. No cloud API key is needed. CPU inference can be slow. To choose a different local model, set DATAPILOT_MODEL before starting. To stop, use **stop-agent.bat** or run `docker compose -f compose.yaml -f compose.agent.yaml down`. Named volumes retain model files, database and uploads.

### Verify a real model run

1. Upload **datasets/workshop.json** and click **Open Workspace**.
2. Under **Columns and optional field definitions**, enter `turnaround_min means repair duration in minutes`. Notes are scoped to this upload while the workspace is open. Use one definition per line.
3. Ask **What is the average repair duration for North during the Day shift?** The matching rows contain 24 and 12 minutes, giving an average of **18 minutes**.
4. Look for **LLM plan · LLM report**, expand **Retrieved context** and check the tool inputs and evidence. The configured model label alone does not prove successful inference. If a model fails, the interface identifies the offline plan or template report separately. The execution log shows which retrieval method ran.
5. For an automated check with Node 22+, run `node scripts/check-agent.mjs` from the root. It uploads its own sample, checks both models, filters, the computed mean and a cited finding, then deletes that temporary dataset. A failing check can mean the model chose an incorrect plan. Inspect `docker compose -f compose.yaml -f compose.agent.yaml logs analyst ollama` and the tool trace.

### Offline exploration

Use `docker compose up --build` without the agent overlay for a lighter installation. Stop the other stack first. Without a configured model, LangGraph uses schema-based exploration, lexical retrieval and report templates. Start with the suggested questions in Workspace. Use the agent stack for natural-language filtering and adaptive planning.

## Retrieval and execution

- Each request builds LangChain Documents from the current column profiles and optional notes. A BaseRetriever ranks definitions, expands the question and selects column descriptions. The agent stack combines TF-IDF with cosine similarity from Ollama embeddings. Without embeddings the retriever uses TF-IDF. The separate methodology store supplies statistical and visualization guidelines.
- LangChain prompt templates and runnable chains feed retrieved context into both the planner and reporter. The planner returns a typed tool plan. LangGraph runs profile → retrieve → plan → execute → reflect, repeats for follow-up tools within the step budget, then validates and reports. Training requests pause for approval.
- The query_table tool supports equality, inequalities and literal text matching, up to six AND filters, counts, missing values, distinct counts, grouped rankings, mean, median, sum and extrema. Computations run on the table. Retrieved documents supply context, never a sample for numeric aggregation.
- Inspect each plan before trusting the result. A language model can choose the wrong metric or filter. Unsupported questions, ambiguous headers and data spread over multiple sheets may require reformulation or preprocessing. There is no automatic join across uploads.

## More examples for offline exploration

1. In Upload, select `datasets/sales_churn_analytics.csv`. Review the profile, then open Workspace and ask **Show the revenue trend by region**. The offline planner runs a quarterly time series, a separate regional aggregation, correlations and a chart by date. North has the largest regional total at 5,990.
2. Open the report and click a numbered citation. Check the underlying tool result, then use Print to save a PDF.
3. Upload `datasets/subscriptions.csv` and ask **Predict churn**. Skip training to finish the descriptive report. Run again and approve to inspect a random forest on a single holdout. Look for a pending run in Dashboard if you navigate away.
4. Open Model lab, select subscriptions.csv, choose churn_risk and Classification, then click **Train & compare**. Inspect excluded columns, compare macro F1 and download the JSON. The button explicitly starts training independently of the Workspace approval setting.
5. For regression, use sales_churn_analytics.csv with revenue as the target. With just 30 rows this demonstrates the interface. Avoid generalizing from the scores.

## Reproducing the churn experiment

The synthetic subscription dataset contains 1,200 independent customers. Run `python datasets/generate.py` from the repository root to regenerate it. The generator uses seed 42, a nonlinear low-usage term and stochastic labels. Some satisfaction ratings are missing.

| Model | Macro F1 | Accuracy |
| --- | ---: | ---: |
| Majority class | 0.42721 | 0.74583 |
| Logistic regression | 0.70535 | 0.80333 |
| Random forest | 0.65245 | 0.77583 |

These are pooled out-of-fold predictions measured on the included synthetic data. The majority classifier gets almost 75% accuracy while missing every churn case. Macro F1 gives each class equal weight. The generator uses a mostly linear log-odds function, which helps explain why logistic regression performs well here.

All models see the same five shuffled folds with seed 42. Classification uses stratified folds. Regression uses ordinary K-fold and reports MAE, RMSE and R². Each training fold fits its own imputers, scaling and categorical encoding. The benchmark removes missing targets and exact duplicate rows, excludes ID-style names, constants, exact target copies and high-cardinality text, and allows manual exclusion. These checks cannot detect all leakage. Review post-outcome variables and use group or time splits for dependent data. Reserve a separate final test set before claiming performance on new data.

## Architecture

- React, TypeScript, Tailwind and Plotly provide uploads, history, the analysis workspace, evidence navigation and model comparison. The browser calls the relative /api path.
- Express handles uploads and stores profiles, sessions and reports in MongoDB. It resolves dataset IDs to server paths. The analysis service reads the same upload directory through a read-only Docker mount.
- FastAPI runs a LangGraph workflow for profiling, planning, tool execution, reflection, validation and reporting. Approval pauses before model training. Skipping resumes the remaining analysis with ML disabled.
- The audit checks key finding references and approximate numeric matches against cited outputs. This cannot establish meaning, causality or the correctness of every sentence. A failed tool is visible in the raw observations.
- Model lab runs a separate scikit-learn evaluation pipeline. Results are downloadable and transient. Analysis reports persist in MongoDB.

## Windows development setup

Use Python 3.12, Node.js 22 or 24, npm and a running local MongoDB on port 27017. Start three PowerShell terminals in the project root. No environment files are required for the defaults.

**Terminal 1 — analysis service**

```powershell
cd ai-service
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — API**

```powershell
cd backend
npm ci
npm run build
npm start
```

**Terminal 3 — web**

```powershell
cd frontend
npm ci
npm run dev
```

Open http://127.0.0.1:3000. If the gateway fails to start, check MongoDB and the backend MONGODB_URI setting. Check /health on ports 5000 and 8000 for local development. Keep the two services on the same machine with the supplied directory structure.

## Optional integrations

For local Python development, copy ai-service/.env.example to ai-service/.env and set LLM_PROVIDER, LLM_MODEL and the matching key. OpenAI and the Ollama-compatible endpoint use the installed OpenAI client. For Anthropic or Chroma install optional.txt in the same environment. Set USE_CHROMA=1 for vector retrieval, which may download an embedding model. Restart the service after changes. The base Compose file uses the offline planner. The agent overlay configures Ollama automatically. For an existing local Ollama installation, set LLM_PROVIDER=ollama, LLM_MODEL=qwen2.5:3b, OLLAMA_BASE_URL=http://127.0.0.1:11434/v1 and EMBEDDING_MODEL=nomic-embed-text in ai-service/.env after pulling both models.

Use public or synthetic data. Configuring a hosted provider can send questions, column names, statistics and observation excerpts to that provider. Keep local .env files private.

## Verification

Run `python -m pytest -q` inside ai-service with the project environment active and keys unset. Run `npm ci` and `npm run build` in each JavaScript service. The GitHub Actions workflow also validates the Compose configuration.

## Operating limits

- Use trusted CSV, TSV, XLSX (first sheet), JSON (array of flat objects) or JSONL (one flat object per line) files up to 50 MB, 250 columns and five million cells. Parsing happens before the cell-count check. Prefer small tables because large charts and reports may exceed MongoDB document limits.
- Model lab supports 15 to 20,000 distinct labeled rows and up to 60 columns. Classification requires 2–20 classes and at least five rows per class.
- Local launch is single-user by default. Keep it on loopback. Hosted launch requires authentication and scopes records to the signed-in account. Use a separate database for hosted data.
- The custom Python execution endpoint is disabled. The experimental code runner is retained for isolated tests and is excluded from normal workflow execution.

## Analyze multiple files together

Choose up to eight flat files at once under Upload, or tick previously saved datasets. Each file is saved independently. If one upload fails, review the selected files before continuing. Choose **Create combined dataset**, then **Open Workspace**. Model Lab can also use the saved result.

Try these sample files from `datasets/multi`.

- **Stack rows** with orders.csv and more_orders.csv. Matching column names are required in any order. Ask “Count orders by source_file.” Expect 4 and 2. Repeated rows are retained. The column name source_file is reserved.
- **Join by column** with orders.csv first and rates.csv second. Select hour. Expect four matched orders. Ask “Sum rider_cost_per_order by city.” Pune totals 100 and Delhi totals 92. The first table may contain repeated hours. Each later table must have unique, nonempty hours. Missing matches leave empty cells. Review match counts before interpreting totals. Later columns with conflicting names get a table number suffix.
- To combine all three, first stack the order files. Then select that saved stack and rates.csv and join by hour.

The combined dataset is an independent CSV snapshot. It does not change if an original is deleted or replaced. DataPilot uses inferred types, so use consistent keys and prefix numeric-looking codes with letters if leading zeros matter. Limits include 50 MB per file, 50 MB for the output, five million total input cells, five million output cells and 250 output columns. Join supports one shared column at a time. For stacking, source filenames appear in the data and can be included in model context.
