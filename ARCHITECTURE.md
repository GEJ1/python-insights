# Python Insights – Architecture

## System Overview

```
┌────────────────────────────────────────────────────────────────────────┐
│                           BROWSER (Client)                             │
│                                                                        │
│  ┌──────────────────┐  ┌──────────────────┐  ┌───────────────────┐   │
│  │  Monaco Editor   │  │  React Flow      │  │  AI Insights      │   │
│  │  (code input)    │  │  (memory graph)  │  │  (LLM step panel) │   │
│  └────────┬─────────┘  └────────┬─────────┘  └────────┬──────────┘   │
│           │                     │                      │              │
│           └──────── Next.js + Tailwind CSS ────────────┘              │
└─────────────────────────────┬──────────────────────────────────────────┘
                              │  HTTP POST /execute
                              │  WebSocket  /execute/ws
                              ▼
┌────────────────────────────────────────────────────────────────────────┐
│                       MAIN API  (FastAPI :8000)                        │
│                                                                        │
│  ┌─────────────────┐   ┌──────────────────┐   ┌──────────────────┐   │
│  │  Session Manager│   │ Sandbox Manager  │   │  /execute routes  │   │
│  │  (session TTL)  │   │ (Docker spawner) │   │  (HTTP + WS)      │   │
│  └─────────────────┘   └────────┬─────────┘   └──────────────────┘   │
└───────────────────────────────── │ ──────────────────────────────────┘
                                   │  HTTP POST /run  (127.0.0.1:18xxx)
                    ┌──────────────┼──────────────┐
                    ▼              ▼              ▼
          ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
          │  Sandbox     │ │  Sandbox     │ │  Sandbox     │  …up to 50
          │  Container 1 │ │  Container 2 │ │  Container N │
          │  :8001       │ │  :8001       │ │  :8001       │
          │              │ │              │ │              │
          │  tracer.py   │ │  tracer.py   │ │  tracer.py   │
          │  serializer  │ │  serializer  │ │  serializer  │
          └──────────────┘ └──────────────┘ └──────────────┘
            --network=none   --memory=256m    --cpus=0.5
            --read-only      --pids-limit=64
```

## Data Flow

```
User types code
      │
      ▼
Monaco Editor  ──POST /execute──►  Main API
                                       │
                                  get or create session
                                       │
                                  forward to sandbox container
                                       │
                                  sandbox: sys.settrace
                                       │
                                  serializer.py converts
                                  every local variable →
                                  typed JSON node
                                       │
                                  ref_edges computed
                                  (shared object IDs)
                                       │
                ◄──── [steps] ─────────┘
                      │
                  Frontend renders:
                    • TraceStep list  → Time-Travel slider
                    • locals dict     → Memory Panel
                    • ref_edges       → React Flow graph
                    • DataFrame nodes → Interactive table
                    • ndarray nodes   → Visual matrix
```

## Serializer JSON Schema

Every variable in a trace step is one of these node types:

| type        | value shape                                           |
|-------------|-------------------------------------------------------|
| `none`      | `null`                                                |
| `bool`      | `true` / `false`                                      |
| `int`       | number                                                |
| `float`     | number \| `"NaN"` \| `"Infinity"` \| `"-Infinity"`   |
| `complex`   | `{real, imag}`                                        |
| `str`       | `{value, length, truncated}`                          |
| `bytes`     | `{value: number[], length}`                           |
| `list`      | `{value: Node[], length, truncated}`                  |
| `tuple`     | `{value: Node[], length, truncated}`                  |
| `set`       | `{value: Node[], length, truncated}`                  |
| `dict`      | `{value: [{key: Node, val: Node}], length, truncated}`|
| `dataframe` | `{shape, columns, dtypes, index, data, stats}`        |
| `series`    | `{name, dtype, length, index, values}`                |
| `ndarray`   | `{shape, dtype, ndim, size, flat_sample, nested, stats}`|
| `range`     | `{start, stop, step, length}`                         |
| `generator` | `{note}`  (not consumed)                              |
| `function`  | `{name, module, doc}`                                 |
| `class`     | `{name, module, bases}`                               |
| `instance`  | `{class, module, attrs: {name: Node}}`                |
| `ref`       | pointer to already-seen object (enables graph edges)  |

## Security Model

| Control                    | Mechanism                              |
|----------------------------|----------------------------------------|
| Network isolation          | `docker run --network=none`            |
| Read-only FS               | `--read-only` + `/tmp` tmpfs           |
| Memory cap                 | `--memory=256m`                        |
| CPU cap                    | `--cpus=0.5`                           |
| Process cap                | `--pids-limit=64`                      |
| No privilege escalation    | `--security-opt=no-new-privileges`     |
| Non-root user              | `USER sandbox` in Dockerfile.sandbox   |
| Session TTL                | 10 minutes of inactivity → destroyed   |
| Step cap                   | MAX_STEPS=1000 per execution           |
| Depth cap                  | MAX_DEPTH=10 in serializer recursion   |

## Directory Structure

```
python-insights/
├── backend/
│   ├── main.py                  # FastAPI entry (main API)
│   ├── sandbox_runner.py        # FastAPI entry (runs inside sandbox)
│   ├── api/routes/
│   │   └── execution.py         # POST /execute, WS /execute/ws
│   ├── core/
│   │   ├── serializer.py        # ← KEY MODULE (this document)
│   │   ├── tracer.py            # sys.settrace engine
│   │   └── sandbox.py           # Docker orchestrator
│   ├── models/
│   │   └── trace.py             # Pydantic schemas
│   ├── Dockerfile               # Main API image
│   ├── Dockerfile.sandbox       # Sandbox image
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── app/                 # Next.js App Router pages
│       └── components/
│           ├── CodeEditor.tsx   # Monaco integration
│           ├── MemoryGraph.tsx  # React Flow reference map
│           ├── DataFrameTable.tsx
│           └── TimeTravel.tsx   # Step slider
└── docker-compose.yml
```
