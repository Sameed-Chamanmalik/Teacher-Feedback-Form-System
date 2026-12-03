from __future__ import annotations

import os
import re
import secrets
from datetime import datetime, timezone
from functools import wraps
from pathlib import Path
from typing import Any

from flask import Flask, g, jsonify, request, send_from_directory, session
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import func, inspect, text
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)

app = Flask(__name__, static_folder=str(STATIC_DIR), static_url_path="/static")
app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv(
    "DATABASE_URL", f"sqlite:///{(DATA_DIR / 'feedback.db').as_posix()}"
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["SECRET_KEY"] = os.getenv("FLASK_SECRET_KEY") or secrets.token_hex(32)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.getenv("SESSION_COOKIE_SECURE", "").lower() in {
    "1", "true", "yes"
}

db = SQLAlchemy(app)


class Teacher(db.Model):
    __tablename__ = "teachers"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False, unique=True)
    department = db.Column(db.String(80), nullable=False)
    college = db.Column(db.String(120), nullable=False, default="")
    subjects = db.Column(db.JSON, nullable=False, default=list)

    def as_dict(self) -> dict[str, Any]:
        return {"id": self.id, "name": self.name, "department": self.department,
                "college": self.college, "subjects": self.subjects or []}


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(254), nullable=False, unique=True)
    password_hash = db.Column(db.String(256), nullable=False)
    role = db.Column(db.String(20), nullable=False)
    full_name = db.Column(db.String(80), nullable=False)
    department = db.Column(db.String(80), nullable=False, default="")
    college = db.Column(db.String(120), nullable=False, default="")
    student_id = db.Column(db.String(20), nullable=False, default="")
    semester = db.Column(db.String(20), nullable=False, default="")
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), unique=True)

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.id, "email": self.email, "role": self.role,
            "name": self.full_name, "department": self.department,
            "college": self.college, "studentId": self.student_id,
            "semester": self.semester, "teacherId": self.teacher_id,
        }


class Feedback(db.Model):
    __tablename__ = "feedback"

    id = db.Column(db.Integer, primary_key=True)
    student_name = db.Column(db.String(80), nullable=False)
    usn = db.Column(db.String(20), nullable=False)
    department = db.Column(db.String(255), nullable=False)
    semester = db.Column(db.String(20), nullable=False)
    teacher_id = db.Column(db.Integer, nullable=False)
    teacher_name = db.Column(db.String(255), nullable=False)
    subject = db.Column(db.String(255), nullable=False)
    teaching_rating = db.Column(db.Integer, nullable=False)
    communication_rating = db.Column(db.Integer, nullable=False)
    punctuality_rating = db.Column(db.Integer, nullable=False)
    comments = db.Column(db.String(1000), nullable=False)
    date = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.id, "studentName": self.student_name, "usn": self.usn,
            "department": self.department, "semester": self.semester,
            "teacherId": self.teacher_id, "teacherName": self.teacher_name,
            "subject": self.subject, "teachingRating": self.teaching_rating,
            "communicationRating": self.communication_rating,
            "punctualityRating": self.punctuality_rating, "comments": self.comments,
            "date": self.date.isoformat() if self.date else None,
        }


def error(message: str, status: int):
    return jsonify(message=message), status


def json_body() -> dict[str, Any]:
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ValueError("A JSON object is required")
    return body


def required_text(body: dict[str, Any], key: str, label: str, maximum: int) -> str:
    value = body.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{label} is required")
    value = value.strip()
    if len(value) > maximum:
        raise ValueError(f"{label} must be {maximum} characters or fewer")
    return value


def feedback_values(body: dict[str, Any]) -> dict[str, Any]:
    values = {
        "student_name": required_text(body, "studentName", "Student name", 80),
        "usn": required_text(body, "usn", "USN", 20).upper(),
        "department": required_text(body, "department", "Department", 255),
        "semester": required_text(body, "semester", "Semester", 20),
        "teacher_name": required_text(body, "teacherName", "Teacher name", 255),
        "subject": required_text(body, "subject", "Subject", 255),
        "comments": required_text(body, "comments", "Overall feedback", 1000),
    }
    try:
        teacher_id = int(body.get("teacherId"))
    except (TypeError, ValueError):
        raise ValueError("A teacher is required") from None
    if teacher_id < 1:
        raise ValueError("A teacher is required")
    values["teacher_id"] = teacher_id
    for api_key, model_key in (("teachingRating", "teaching_rating"),
                               ("communicationRating", "communication_rating"),
                               ("punctualityRating", "punctuality_rating")):
        try:
            rating = int(body.get(api_key))
        except (TypeError, ValueError):
            raise ValueError("Ratings must be between 1 and 5") from None
        if rating < 1 or rating > 5:
            raise ValueError("Ratings must be between 1 and 5")
        values[model_key] = rating
    return values


def teacher_values(body: dict[str, Any]) -> dict[str, Any]:
    name = required_text(body, "name", "Teacher name", 80)
    department = required_text(body, "department", "Department", 80)
    college = body.get("college", "")
    if not isinstance(college, str) or len(college.strip()) > 120:
        raise ValueError("College name must be 120 characters or fewer")
    raw_subjects = body.get("subjects")
    if not isinstance(raw_subjects, list):
        raise ValueError("Add at least one subject")
    subjects: list[str] = []
    seen: set[str] = set()
    for item in raw_subjects:
        if isinstance(item, str) and item.strip() and item.strip().casefold() not in seen:
            subject = item.strip()
            if len(subject) > 255:
                raise ValueError("Subject must be 255 characters or fewer")
            subjects.append(subject)
            seen.add(subject.casefold())
    if not subjects:
        raise ValueError("Add at least one subject")
    return {"name": name, "department": department, "college": college.strip(),
            "subjects": subjects}


def valid_email(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("A valid email address is required")
    email = value.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError("A valid email address is required")
    return email


def register_values(body: dict[str, Any]) -> dict[str, Any]:
    role = body.get("role")
    if role not in ("student", "teacher"):
        raise ValueError("Choose a student or teacher account")
    email = valid_email(body.get("email"))
    password = body.get("password")
    if not isinstance(password, str) or len(password) < 10:
        raise ValueError("Password must be at least 10 characters")
    values: dict[str, Any] = {
        "role": role,
        "email": email,
        "password_hash": generate_password_hash(password),
        "full_name": required_text(body, "name", "Name", 80),
        "department": required_text(body, "department", "Department", 80),
        "college": required_text(body, "college", "College name", 120),
    }
    if role == "student":
        values["student_id"] = required_text(body, "studentId", "Student ID", 20).upper()
        semester = required_text(body, "semester", "Semester", 2)
        if semester not in {str(n) for n in range(1, 9)}:
            raise ValueError("Choose a semester from 1 to 8")
        values["semester"] = semester
    return values


def roles_required(*roles: str):
    def decorate(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            user_id = session.get("user_id")
            user = db.session.get(User, user_id) if user_id else None
            if user is None:
                return error("Please log in to continue", 401)
            if roles and user.role not in roles:
                return error("You do not have permission to access this resource", 403)
            g.current_user = user
            return view(*args, **kwargs)
        return wrapped
    return decorate


@app.errorhandler(ValueError)
def handle_value_error(exc: ValueError):
    return error(str(exc), 400)


@app.get("/")
def home():
    return send_from_directory(STATIC_DIR, "index.html")


# The existing frontend uses relative css/ and js/ asset URLs. Keep them working
# both when Flask serves the app and when GitHub Pages serves the repository root.
@app.get("/css/<path:filename>")
def css_assets(filename: str):
    return send_from_directory(STATIC_DIR / "css", filename)


@app.get("/js/<path:filename>")
def js_assets(filename: str):
    return send_from_directory(STATIC_DIR / "js", filename)


@app.get("/api/auth/me")
def auth_me():
    user_id = session.get("user_id")
    user = db.session.get(User, user_id) if user_id else None
    return jsonify(user=user.as_dict() if user else None)


@app.post("/api/auth/login")
def auth_login():
    body = json_body()
    email = valid_email(body.get("email"))
    password = body.get("password")
    user = User.query.filter_by(email=email).first()
    if not user or not isinstance(password, str) or not check_password_hash(user.password_hash, password):
        return error("Email or password is incorrect", 401)
    session.clear()
    session["user_id"] = user.id
    return jsonify(user=user.as_dict())


@app.post("/api/auth/register")
def auth_register():
    values = register_values(json_body())
    if User.query.filter_by(email=values["email"]).first():
        return error("An account with this email already exists", 409)

    if values["role"] == "teacher":
        if Teacher.query.filter(func.lower(Teacher.name) == values["full_name"].lower()).first():
            return error("A teacher profile with this name already exists", 409)
        teacher = Teacher(name=values["full_name"], department=values["department"],
                          college=values["college"], subjects=["General"])
        db.session.add(teacher)
        try:
            db.session.flush()
        except IntegrityError:
            db.session.rollback()
            return error("A teacher profile with this name already exists", 409)
        values["teacher_id"] = teacher.id

    user = User(**values)
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return error("An account with this email or teacher profile already exists", 409)
    session.clear()
    session["user_id"] = user.id
    return jsonify(user=user.as_dict()), 201


@app.post("/api/auth/logout")
def auth_logout():
    session.clear()
    return jsonify(message="Logged out")


@app.get("/api/teachers")
@roles_required("student", "admin")
def list_teachers():
    return jsonify([teacher.as_dict() for teacher in Teacher.query.order_by(Teacher.id).all()])


@app.post("/api/teachers")
@roles_required("admin")
def create_teacher():
    values = teacher_values(json_body())
    if Teacher.query.filter(func.lower(Teacher.name) == values["name"].lower()).first():
        return error("A teacher with this name already exists", 400)
    teacher = Teacher(**values)
    db.session.add(teacher)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return error("A teacher with this name already exists", 400)
    return jsonify(teacher.as_dict()), 201


@app.put("/api/teachers/<int:teacher_id>")
@roles_required("admin")
def update_teacher(teacher_id: int):
    teacher = db.session.get(Teacher, teacher_id)
    if teacher is None:
        return error(f"Teacher {teacher_id} not found", 404)
    values = teacher_values(json_body())
    duplicate = Teacher.query.filter(func.lower(Teacher.name) == values["name"].lower(),
                                     Teacher.id != teacher_id).first()
    if duplicate:
        return error("A teacher with this name already exists", 400)
    for key, value in values.items():
        setattr(teacher, key, value)
    db.session.commit()
    return jsonify(teacher.as_dict())


@app.delete("/api/teachers/<int:teacher_id>")
@roles_required("admin")
def delete_teacher(teacher_id: int):
    teacher = db.session.get(Teacher, teacher_id)
    if teacher is None:
        return error(f"Teacher {teacher_id} not found", 404)
    if User.query.filter_by(teacher_id=teacher.id).first():
        return error("A teacher with a login account cannot be deleted", 409)
    db.session.delete(teacher)
    db.session.commit()
    return "", 204


@app.get("/api/feedback")
@roles_required("teacher", "admin")
def list_feedback():
    query = Feedback.query
    if g.current_user.role == "teacher":
        query = query.filter_by(teacher_id=g.current_user.teacher_id)
    return jsonify([item.as_dict() for item in query.order_by(Feedback.id).all()])

@app.post("/api/feedback")
@roles_required("student")
def create_feedback():
    values = feedback_values(json_body())
    teacher = db.session.get(Teacher, values["teacher_id"])
    if teacher is None:
        return error("The selected teacher does not exist", 400)
    if values["subject"] not in (teacher.subjects or []):
        return error("Choose a subject offered by the selected teacher", 400)
    values.update({
        "student_name": g.current_user.full_name,
        "usn": g.current_user.student_id,
        "department": g.current_user.department,
        "semester": g.current_user.semester,
        "teacher_name": teacher.name,
    })
    item = Feedback(**values)
    db.session.add(item)
    db.session.commit()
    return jsonify(item.as_dict()), 201


@app.get("/api/feedback/<int:feedback_id>")
@roles_required("teacher", "admin")
def get_feedback(feedback_id: int):
    item = db.session.get(Feedback, feedback_id)
    if item is None:
        return error(f"Feedback {feedback_id} not found", 404)
    if g.current_user.role == "teacher" and item.teacher_id != g.current_user.teacher_id:
        return error(f"Feedback {feedback_id} not found", 404)
    return jsonify(item.as_dict())

@app.put("/api/feedback/<int:feedback_id>")
@roles_required("admin")
def update_feedback(feedback_id: int):
    item = db.session.get(Feedback, feedback_id)
    if item is None:
        return error(f"Feedback {feedback_id} not found", 404)
    for key, value in feedback_values(json_body()).items():
        setattr(item, key, value)
    db.session.commit()
    return jsonify(item.as_dict())


@app.delete("/api/feedback/<int:feedback_id>")
@roles_required("admin")
def delete_feedback(feedback_id: int):
    item = db.session.get(Feedback, feedback_id)
    if item is None:
        return error(f"Feedback {feedback_id} not found", 404)
    db.session.delete(item)
    db.session.commit()
    return "", 204


def initialize_database() -> None:
    with app.app_context():
        db.create_all()
        if "college" not in {column["name"] for column in inspect(db.engine).get_columns("teachers")}:
            with db.engine.begin() as connection:
                connection.execute(text(
                    "ALTER TABLE teachers ADD COLUMN college VARCHAR(120) NOT NULL DEFAULT ''"
                ))
        if Teacher.query.count() == 0:
            db.session.add_all([
                Teacher(name="Dr. Anita Rao", department="Computer Science",
                        subjects=["Python Programming", "Data Structures"]),
                Teacher(name="Prof. Ramesh Kumar", department="Computer Science",
                        subjects=["DBMS", "Operating Systems"]),
                Teacher(name="Dr. Meera Iyer", department="Mathematics",
                        subjects=["Engineering Mathematics", "Discrete Mathematics"]),
            ])
            db.session.commit()
        if User.query.filter_by(role="admin").count() == 0:
            db.session.add(User(
                email=os.getenv("ADMIN_EMAIL", "campusvoice.admin@gmail.com").strip().lower(),
                password_hash=generate_password_hash(
                    os.getenv("ADMIN_PASSWORD", "CampusVoiceAdmin!2026")
                ),
                role="admin",
                full_name="Campus Voice Administrator",
            ))
            db.session.commit()


initialize_database()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "8080")), debug=False)
