# Teacher Feedback System

A full-stack teacher feedback application with a Flask/Python REST backend and a dependency-free HTML, CSS, and JavaScript frontend.

## Features

- Add, edit, and delete teacher profiles.
- Submit, view, search, edit, and delete student feedback.
- Filter dashboard results by teacher and subject.
- Store data persistently in SQLite.
- Use local browser storage when the static page is opened directly without Flask.

## Technology

- **Backend:** Python 3 and Flask
- **Database:** SQLite through Flask-SQLAlchemy
- **Frontend:** HTML5, CSS, and vanilla JavaScript
- **Required Python packages:** Flask and Flask-SQLAlchemy

No external build tools or database server are required.

## Project Structure

```text
app.py              # Flask application and REST API
index.html          # Frontend entry page
css/                # Frontend styles
js/                 # Frontend application scripts
requirements.txt    # Python dependencies
data/               # Runtime SQLite database
```

## Requirements

- Python 3.10 or newer
- `pip`
- A modern web browser

## Run on Windows

Open PowerShell in the project directory:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python app.py
```

Then open <http://localhost:8080>.

If PowerShell blocks environment activation, use Command Prompt instead:

```bat
py -m venv .venv
.venv\Scripts\activate.bat
python -m pip install -r requirements.txt
python app.py
```

## Run on macOS or Linux

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python app.py
```

Then open <http://localhost:8080>.

The server creates `data/feedback.db` automatically on first startup and seeds three sample teachers if the teacher table is empty.

## Configuration

The server uses these optional environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP port |
| `DATABASE_URL` | `sqlite:///data/feedback.db` | SQLAlchemy-compatible database URL |

PowerShell examples:

```powershell
$env:PORT = "5000"
$env:DATABASE_URL = "sqlite:///C:/path/to/feedback.db"
python app.py
```

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET`, `POST` | `/api/feedback` | List or submit feedback |
| `GET`, `PUT`, `DELETE` | `/api/feedback/<id>` | Read, update, or delete feedback |
| `GET`, `POST` | `/api/teachers` | List or add a teacher |
| `PUT`, `DELETE` | `/api/teachers/<id>` | Update or delete a teacher |

API responses use the camelCase field names expected by the frontend. Invalid requests return `400` with a JSON `message`; missing records return `404`.

## Static Frontend on GitHub Pages

The frontend can be hosted directly from the repository root. The Flask server is still required for shared, persistent API data.

When `index.html` is opened directly from disk, it falls back to browser `localStorage`. That mode is not shared across users or devices.
