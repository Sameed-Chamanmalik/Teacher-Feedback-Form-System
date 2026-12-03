from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, request, send_from_directory
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)

app = Flask(__name__, static_folder=str(STATIC_DIR), static_url_path="/static")
app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv(
    "DATABASE_URL", f"sqlite:///{(DATA_DIR / 'feedback.db').as_posix()}"
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db = SQLAlchemy(app)


class Teacher(db.Model):
    __tablename__ = "teachers"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False, unique=True)
    department = db.Column(db.String(80), nullable=False)
    subjects = db.Column(db.JSON, nullable=False, default=list)

    def as_dict(self) -> dict[str, Any]:
        return {"id": self.id, "name": self.name, "department": self.department,
                "subjects": self.subjects or []}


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
    return {"name": name, "department": department, "subjects": subjects}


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


@app.get("/api/teachers")
def list_teachers():
    return jsonify([teacher.as_dict() for teacher in Teacher.query.order_by(Teacher.id).all()])


@app.post("/api/teachers")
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
def delete_teacher(teacher_id: int):
    teacher = db.session.get(Teacher, teacher_id)
    if teacher is None:
        return error(f"Teacher {teacher_id} not found", 404)
    db.session.delete(teacher)
    db.session.commit()
    return "", 204


@app.get("/api/feedback")
def list_feedback():
    return jsonify([item.as_dict() for item in Feedback.query.order_by(Feedback.id).all()])


@app.post("/api/feedback")
def create_feedback():
    item = Feedback(**feedback_values(json_body()))
    db.session.add(item)
    db.session.commit()
    return jsonify(item.as_dict()), 201


@app.get("/api/feedback/<int:feedback_id>")
def get_feedback(feedback_id: int):
    item = db.session.get(Feedback, feedback_id)
    if item is None:
        return error(f"Feedback {feedback_id} not found", 404)
    return jsonify(item.as_dict())


@app.put("/api/feedback/<int:feedback_id>")
def update_feedback(feedback_id: int):
    item = db.session.get(Feedback, feedback_id)
    if item is None:
        return error(f"Feedback {feedback_id} not found", 404)
    for key, value in feedback_values(json_body()).items():
        setattr(item, key, value)
    db.session.commit()
    return jsonify(item.as_dict())


@app.delete("/api/feedback/<int:feedback_id>")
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


initialize_database()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "8080")), debug=False)
