# 🐍 Python Insights

Plataforma educativa que visualiza la ejecución de código Python paso a paso, con enfoque en Data Science y comprensión de la memoria.

---

## ¿Qué permite hacer?

### 1. Ejecutar código Python y ver cada paso

Escribís código en el editor (izquierda) y presionás **Run**. La plataforma ejecuta el código línea por línea usando `sys.settrace` y captura el estado completo de la memoria en cada paso.

```python
a = [1, 2, 3]
b = a           # b apunta al mismo objeto que a
b.append(4)     # modifica a también
```

### 2. Inspeccionar variables en tiempo real (panel Variables)

En cada paso podés ver todas las variables que existen en ese momento con:

- **Tipo** de dato (`list`, `int`, `str`, `dataframe`, `ndarray`, etc.)
- **Valor** renderizado según el tipo (tabla para DataFrames, grilla para arrays)
- **Dirección de memoria** (`0x7f31dfd070`) — el ID real del objeto en Python
- **Highlight de cambios**: verde = variable nueva, amarillo = variable modificada

### 3. Visualizar DataFrames como tablas interactivas

Cuando una variable es un `pandas.DataFrame` o `pd.Series`, se muestra como una tabla con:

- Columnas clickeables para ordenar (ascendente / descendente)
- Badge con el `dtype` de cada columna (`int64`, `object`, etc.)
- Sección `describe()` desplegable con estadísticas descriptivas
- Aviso de truncamiento si el DataFrame supera 50 filas o 30 columnas

```python
import pandas as pd
df = pd.DataFrame({'nombre': ['Ana', 'Bob'], 'nota': [95, 87]})
```

### 4. Visualizar arrays NumPy como matrices con heatmap

Los `numpy.ndarray` se renderizan como:

- **1D**: barra horizontal de celdas
- **2D**: grilla con color según valor (azul oscuro = mínimo, cyan = máximo)
- Estadísticas μ (media) y σ (desvío estándar) visibles

```python
import numpy as np
matrix = np.arange(1, 10).reshape(3, 3)
```

### 5. Time-Travel Debugging — barra inferior

La barra deslizante permite **viajar en el tiempo** por la ejecución:

| Control | Acción |
|---|---|
| Arrastrar el slider | Saltar a cualquier paso |
| `←` `→` | Paso anterior / siguiente |
| `Home` / `End` | Primer / último paso |
| Botones ⏮ ⏭ | Primer / último paso |

Cada posición del slider muestra:
- Evento: `line` (ejecución de línea), `return` (retorno de función), `exception` (error)
- Número de línea y scope (función o módulo)
- El código fuente de esa línea

### 6. Grafo de Referencias (pestaña Memory Graph)

Muestra los objetos en memoria como nodos de un grafo:

- Un nodo por variable, coloreado según su tipo
- **Flechas animadas** cuando dos variables apuntan al mismo objeto (alias)
- Layout automático con Dagre
- Minimap para navegar grafos grandes
- Zoom y pan con el mouse

```python
x = [1, 2, 3]
y = x          # x e y convergen en un mismo nodo con flecha entre ellos
```

### 7. AI Insights — diff de memoria

Panel inferior (desplegable) que muestra qué cambió en cada paso:

- 🟢 **Variable nueva** — aparece marcada en verde
- 🟡 **Variable modificada** — marcada en amarillo
- 🔴 **Variable eliminada** — marcada en rojo

> Preparado para conectar a un LLM que explique en lenguaje natural qué ocurrió en cada paso (activar con `NEXT_PUBLIC_AI_ENABLED=true`).

---

## Cómo usarlo

### Requisitos

- Python 3.10+
- Node.js 18+ (recomendado: v20 vía nvm)
- Docker (opcional, para modo producción con sandboxing real)

### Levantar el backend

```bash
cd python-insights/

# Crear entorno virtual e instalar dependencias
python3.10 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt

# Terminal 1 — Sandbox runner (ejecuta el código del usuario)
.venv/bin/python -m uvicorn backend.sandbox_runner:app \
    --host 127.0.0.1 --port 8001

# Terminal 2 — API principal (DEV_MODE evita Docker)
DEV_MODE=true .venv/bin/python -m uvicorn backend.main:app \
    --host 127.0.0.1 --port 8000 --reload
```

La documentación interactiva de la API queda disponible en:
**http://localhost:8000/docs**

### Levantar el frontend

```bash
cd python-insights/frontend/

# Activar Node 20 (si usás nvm)
source ~/.nvm/nvm.sh && nvm use 20

npm install
npm run dev
```

Abrir **http://localhost:3000**

---

## Stack técnico

| Capa | Tecnología |
|---|---|
| Editor de código | Monaco Editor (el de VS Code) |
| Frontend | Next.js 15 + Tailwind CSS + Lucide Icons |
| Grafo de memoria | React Flow (@xyflow/react) + Dagre |
| API principal | FastAPI (Python) |
| Trazado de ejecución | `sys.settrace` |
| Serialización | Módulo propio (`backend/core/serializer.py`) |
| Sandboxing | Docker containers por sesión (prod) / proceso local (dev) |
| Comunicación en tiempo real | WebSocket |

---

## Tipos de objetos soportados

| Tipo Python | Visualización |
|---|---|
| `int`, `float`, `bool`, `str` | Badge con valor y color por tipo |
| `list`, `tuple`, `set` | Lista expandible con índices |
| `dict` | Pares clave → valor expandibles |
| `pandas.DataFrame` | Tabla interactiva con sorting y describe() |
| `pandas.Series` | Tabla de columna única |
| `numpy.ndarray` | Matriz con heatmap de color |
| Instancias de clases | Árbol de atributos expandible |
| Funciones / clases | Badge con nombre y docstring |
| Referencias compartidas | Nodo `ref` + flecha en el grafo |

---

## Arquitectura

```
Browser
  └─ Monaco Editor (código)
  └─ Panel Variables (memoria en el paso actual)
  └─ Memory Graph (React Flow — referencias entre objetos)
  └─ Time-Travel slider
  └─ AI Insights (diff entre pasos)
        │  WebSocket /execute/ws
        ▼
Main API :8000  (FastAPI)
        │  HTTP POST /run
        ▼
Sandbox Runner :8001
  └─ sys.settrace → captura cada línea
  └─ serializer.py → convierte objetos Python a JSON tipado
  └─ ref_edges → detecta variables que apuntan al mismo objeto
```

---

## Limitaciones del MVP

- Máximo **1000 pasos** por ejecución (evita bucles infinitos)
- DataFrames truncados a **50 filas × 30 columnas**
- Arrays truncados a **100 elementos**
- Profundidad máxima de objetos anidados: **10 niveles**
- En modo `DEV_MODE`, todas las sesiones comparten un único proceso sandbox (sin aislamiento real)
- El panel AI Insights muestra diffs pero aún no conecta a un LLM

---

## Próximas funcionalidades

- [ ] Integración con LLM para explicaciones en lenguaje natural por paso
- [ ] Soporte para `matplotlib` / `seaborn` (visualización de gráficos)
- [ ] Exportar ejecución como GIF animado
- [ ] Modo colaborativo (mentor + alumno ven el mismo trace)
- [ ] Modo producción con Docker por sesión habilitado por defecto
