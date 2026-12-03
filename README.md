# Teacher Feedback System

A full-stack teacher feedback application with a Flask/Python REST backend and a dependency-free HTML, CSS, and JavaScript frontend.

## Features

- Student and teacher self-registration with password hashing and session-based sign-in.
- Students can submit feedback only; their name, student ID, department, and semester are taken from their account.
- Teachers can view feedback for their own profile only.
- One seeded administrator can review all feedback and manage teacher profiles.
- Store accounts and feedback persistently in SQLite.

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



Change these before the first launch by setting `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The password must be at least 10 characters. Set `FLASK_SECRET_KEY` to a long, random value when deploying; without it, a temporary key is generated at server startup and sessions will expire when the process restarts. For an HTTPS deployment, also set `SESSION_COOKIE_SECURE=true`. The seeded administrator password is hashed in the database. Registration does not allow creating additional administrator accounts.

Student registration requires name, email, password, department, college, student ID/USN, and semester. Teacher registration requires name, email, password, department, and college; the teacher profile is created with a starter `General` subject, which an administrator can edit in the teacher directory.

## Configuration

The server uses these optional environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP port |
| `DATABASE_URL` | `sqlite:///data/feedback.db` | SQLAlchemy-compatible database URL |
| `FLASK_SECRET_KEY` | Random per server process | Secret used to sign login sessions; configure a stable value when deploying |
| `SESSION_COOKIE_SECURE` | `false` | Set to `true` when serving over HTTPS |
| `ADMIN_EMAIL` | `campusvoice.admin@gmail.com` | Initial administrator email, used only when creating the first admin |
| `ADMIN_PASSWORD` | `CampusVoiceAdmin!2026` | Initial administrator password, used only when creating the first admin |

PowerShell examples:

```powershell
$env:PORT = "5000"
$env:DATABASE_URL = "sqlite:///C:/path/to/feedback.db"
python app.py
```

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/auth/me` | Get the current signed-in account |
| `POST` | `/api/auth/login` | Sign in |
| `POST` | `/api/auth/register` | Register a student or teacher |
| `POST` | `/api/auth/logout` | Sign out |
| `GET`, `POST` | `/api/feedback` | List or submit feedback |
| `GET`, `PUT`, `DELETE` | `/api/feedback/<id>` | Read, update, or delete feedback |
| `GET`, `POST` | `/api/teachers` | List or add a teacher |
| `PUT`, `DELETE` | `/api/teachers/<id>` | Update or delete a teacher |

API responses use the camelCase field names expected by the frontend. Invalid requests return `400` with a JSON `message`; missing records return `404`.

The Flask server is required for login and shared data. Do not publish the app as a static-only site; the localStorage fallback has been removed so authentication and role protections cannot be bypassed by switching storage modes.
