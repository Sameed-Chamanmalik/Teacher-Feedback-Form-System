/* =====================================================================
   1. DATA SERVICE
   All data is read from and written to the authenticated Flask REST API.
   ===================================================================== */
const API_BASE = "/api";

async function api(method, path, body) {
  const res = await fetch(API_BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    let message = "Server error " + res.status;
    try { const body = await res.json(); if (body.message) message = body.message; } catch (e) {}
    throw new Error(message);
  }
  return res.status === 204 ? null : res.json();
}

const DataService = {
  async getAllFeedback() { return api("GET", "/feedback"); },
  async getFeedbackById(id) { return api("GET", "/feedback/" + id); },
  async createFeedback(data) { return api("POST", "/feedback", data); },
  async updateFeedback(id, data) { return api("PUT", "/feedback/" + id, data); },
  async deleteFeedback(id) { return api("DELETE", "/feedback/" + id); },
  async getAllTeachers() { return api("GET", "/teachers"); },
  async createTeacher(data) { return api("POST", "/teachers", data); },
  async updateTeacher(id, data) { return api("PUT", "/teachers/" + id, data); },
  async deleteTeacher(id) { return api("DELETE", "/teachers/" + id); }
};

/* =====================================================================
   2. UI HELPERS
   ===================================================================== */
const $ = id => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function toast(message, type = "success") {
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.textContent = message;
  $("toasts").appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function starsHtml(rating) {
  const r = Math.round(Number(rating) || 0);
  return '<span class="star-display" title="' + Number(rating).toFixed(1) + ' / 5">' +
    "★".repeat(r) + '<span class="off">' + "★".repeat(5 - r) + "</span></span>";
}

function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "-" : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function overallRating(f) {
  return (Number(f.teachingRating) + Number(f.communicationRating) + Number(f.punctualityRating)) / 3;
}

const DEPARTMENTS = ["Computer Science", "Information Science", "Electronics & Communication", "Electrical", "Mechanical", "Civil", "Mathematics"];
const RATING_FIELDS = [
  ["teachingRating", "Teaching Quality Rating"],
  ["communicationRating", "Communication Rating"],
  ["punctualityRating", "Punctuality Rating"]
];

/* =====================================================================
   3. FEEDBACK FORM (used on the student page and in the admin edit modal)
   ===================================================================== */
function feedbackFormHtml(prefix, submitLabel, studentOnly = false) {
  const opt = list => list.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
  const stars = name => {
    let html = `<div class="stars" id="${prefix}-${name}">`;
    for (let i = 5; i >= 1; i--) {
      html += `<input type="radio" name="${prefix}-${name}" id="${prefix}-${name}-${i}" value="${i}">` +
              `<label for="${prefix}-${name}-${i}" title="${i} star${i > 1 ? "s" : ""}">★</label>`;
    }
    return html + "</div>";
  };
  const field = (id, label, input, cls = "") =>
    `<div class="${cls}"><label for="${prefix}-${id}">${label} <span class="req">*</span></label>${input}<div class="field-error" id="${prefix}-err-${id}"></div></div>`;

  return `<div class="form-grid">
    ${studentOnly ? "" : `
    ${field("studentName", "Student Name", `<input type="text" id="${prefix}-studentName" maxlength="80">`)}
    ${field("usn", "USN / Student ID", `<input type="text" id="${prefix}-usn" maxlength="20" placeholder="e.g. 1AB21CS001">`)}
    ${field("department", "Department", `<select id="${prefix}-department"><option value="">Select department</option>${opt(DEPARTMENTS)}</select>`)}
    ${field("semester", "Semester", `<select id="${prefix}-semester"><option value="">Select semester</option>${opt(["1","2","3","4","5","6","7","8"])}</select>`)}
    `}
    ${field("teacherId", "Teacher Name", `<select id="${prefix}-teacherId"><option value="">Select teacher</option></select>`)}
    ${field("subject", "Subject Name", `<select id="${prefix}-subject"><option value="">Select a teacher first</option></select>`)}
    ${RATING_FIELDS.map(([n, l]) => field(n, l, stars(n))).join("")}
    <div class="spacer"></div>
    ${field("comments", "Overall Feedback", `<textarea id="${prefix}-comments" maxlength="1000" placeholder="Share your feedback about the teacher and the subject"></textarea>`, "full")}
  </div>
  <div class="form-actions">
    <button type="submit" class="btn btn-primary">${submitLabel}</button>
    ${studentOnly ? "" : '<button type="reset" class="btn btn-outline">Clear Form</button>'}
  </div>`;
}

let teacherCache = [];

function fillTeacherSelect(prefix, selectedId) {
  const sel = $(prefix + "-teacherId");
  sel.innerHTML = '<option value="">Select teacher</option>' +
    teacherCache.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join("");
  if (selectedId && teacherCache.some(t => t.id === selectedId)) sel.value = selectedId;
}

function fillSubjectSelect(prefix, selectedSubject) {
  const teacher = teacherCache.find(t => t.id === Number($(prefix + "-teacherId").value));
  const sel = $(prefix + "-subject");
  if (!teacher) { sel.innerHTML = '<option value="">Select a teacher first</option>'; return; }
  const subjects = [...teacher.subjects];
  if (selectedSubject && !subjects.includes(selectedSubject)) subjects.push(selectedSubject);
  sel.innerHTML = '<option value="">Select subject</option>' +
    subjects.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  if (selectedSubject) sel.value = selectedSubject;
}

function getRating(prefix, name) {
  const checked = document.querySelector(`input[name="${prefix}-${name}"]:checked`);
  return checked ? Number(checked.value) : 0;
}

function readFeedbackForm(prefix) {
  const teacherId = Number($(prefix + "-teacherId").value) || 0;
  const teacher = teacherCache.find(t => t.id === teacherId);
  const student = prefix === "sf" ? currentUser : null;
  return {
    studentName: student ? student.name : $(prefix + "-studentName").value.trim(),
    usn: student ? student.studentId : $(prefix + "-usn").value.trim().toUpperCase(),
    department: student ? student.department : $(prefix + "-department").value,
    semester: student ? student.semester : $(prefix + "-semester").value,
    teacherId,
    teacherName: teacher ? teacher.name : "",
    subject: $(prefix + "-subject").value,
    teachingRating: getRating(prefix, "teachingRating"),
    communicationRating: getRating(prefix, "communicationRating"),
    punctualityRating: getRating(prefix, "punctualityRating"),
    comments: $(prefix + "-comments").value.trim()
  };
}

// Returns true when valid; shows messages under each invalid field.
function validateFeedback(prefix, data) {
  const errors = {};
  if (prefix !== "sf") {
    if (!data.studentName) errors.studentName = "Student name is required.";
    else if (!/^[A-Za-z .'-]{2,}$/.test(data.studentName)) errors.studentName = "Use letters only (at least 2).";
    if (!data.usn) errors.usn = "USN / Student ID is required.";
    else if (!/^[A-Z0-9-]{4,20}$/.test(data.usn)) errors.usn = "Use 4–20 letters or numbers.";
    if (!data.department) errors.department = "Please select a department.";
    if (!data.semester) errors.semester = "Please select a semester.";
  }
  if (!data.teacherId || !data.teacherName) errors.teacherId = "Please select a teacher.";
  if (!data.subject) errors.subject = "Please select a subject.";
  RATING_FIELDS.forEach(([n]) => {
    if (!(data[n] >= 1 && data[n] <= 5)) errors[n] = "Choose a rating from 1 to 5 stars.";
  });
  if (!data.comments) errors.comments = "Overall feedback is required.";
  else if (data.comments.length < 10) errors.comments = "Please write at least 10 characters.";

  ["studentName","usn","department","semester","teacherId","subject","comments", ...RATING_FIELDS.map(r => r[0])].forEach(key => {
    const errorEl = $(prefix + "-err-" + key);
    const fieldEl = $(prefix + "-" + key);
    if (errorEl) errorEl.textContent = errors[key] || "";
    if (fieldEl) fieldEl.classList.toggle("invalid", !!errors[key]);
  });
  return Object.keys(errors).length === 0;
}

function clearFormErrors(prefix) {
  document.querySelectorAll(`[id^="${prefix}-err-"]`).forEach(e => e.textContent = "");
  document.querySelectorAll(`[id^="${prefix}-"].invalid`).forEach(e => e.classList.remove("invalid"));
}

// ---- Student page form ----
function setupStudentForm() {
  const form = $("feedbackForm");
  form.innerHTML = feedbackFormHtml("sf", "Submit Feedback", true);
  $("sf-teacherId").addEventListener("change", () => fillSubjectSelect("sf"));
  form.addEventListener("reset", () => setTimeout(() => { clearFormErrors("sf"); fillSubjectSelect("sf"); }, 0));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const data = readFeedbackForm("sf");
    if (!validateFeedback("sf", data)) { toast("Please fix the highlighted fields.", "error"); return; }
    try {
      await DataService.createFeedback(data);
      form.reset();
      toast("Thank you! Your feedback was submitted.");
    } catch (err) { toast("Could not submit feedback: " + err.message, "error"); }
  });
}

/* =====================================================================
   4. ADMIN DASHBOARD
   ===================================================================== */
let feedbackCache = [];

async function renderAdmin() {
  try {
    [feedbackCache, teacherCache] = await Promise.all([
      DataService.getAllFeedback(),
      currentUser.role === "admin"
        ? DataService.getAllTeachers()
        : Promise.resolve([{ id: currentUser.teacherId, name: currentUser.name,
            department: currentUser.department, college: currentUser.college, subjects: [] }])
    ]);
  } catch (err) { toast("Could not load data: " + err.message, "error"); return; }

  $("page-admin").querySelector("h1").textContent =
    currentUser.role === "admin" ? "Feedback dashboard" : "Feedback for your classes";
  $("page-admin").querySelector(".subtitle").textContent =
    currentUser.role === "admin" ? "A complete view of student feedback and teaching experience." :
      "Feedback submitted by students for your teacher profile.";
  $("page-admin").querySelector(".toolbar").hidden = currentUser.role !== "admin";
  $("page-admin").querySelector(".stats").hidden = currentUser.role !== "admin";
  $("feedbackTable").closest("table").querySelector("thead th:last-child").textContent =
    currentUser.role === "admin" ? "Actions" : "View";
  $("feedbackTable").closest("table").querySelectorAll("thead th").forEach((th, index) => {
    th.hidden = currentUser.role !== "admin" && index < 3;
  });
  $("statFeedback").textContent = feedbackCache.length;
  $("statTeachers").textContent = teacherCache.length;
  const avg = feedbackCache.length ? feedbackCache.reduce((s, f) => s + overallRating(f), 0) / feedbackCache.length : 0;
  $("statAvg").textContent = avg.toFixed(1) + " / 5";

  // Filter dropdowns: teachers and subjects that appear in feedback or teacher list
  const keepT = $("filterTeacher").value, keepS = $("filterSubject").value;
  const teacherNames = [...new Set([...teacherCache.map(t => t.name), ...feedbackCache.map(f => f.teacherName)])].sort();
  const subjects = [...new Set([...teacherCache.flatMap(t => t.subjects), ...feedbackCache.map(f => f.subject)])].sort();
  $("filterTeacher").innerHTML = '<option value="">All teachers</option>' + teacherNames.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  $("filterSubject").innerHTML = '<option value="">All subjects</option>' + subjects.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  if (teacherNames.includes(keepT)) $("filterTeacher").value = keepT;
  if (subjects.includes(keepS)) $("filterSubject").value = keepS;

  renderFeedbackTable();
}

function renderFeedbackTable() {
  const isAdmin = currentUser.role === "admin";
  const q = isAdmin ? $("searchInput").value.trim().toLowerCase() : "";
  const ft = isAdmin ? $("filterTeacher").value : "", fs = isAdmin ? $("filterSubject").value : "";
  const rows = feedbackCache
    .filter(f => !ft || f.teacherName === ft)
    .filter(f => !fs || f.subject === fs)
    .filter(f => !q || [f.studentName, f.usn, f.teacherName, f.subject, f.comments].join(" ").toLowerCase().includes(q))
    .sort((a, b) => b.id - a.id);

  if (!rows.length) {
    $("feedbackTable").innerHTML = `<tr><td colspan="${isAdmin ? 9 : 6}" class="empty">${feedbackCache.length ? "No feedback matches your search or filters." : "No feedback submitted yet."}</td></tr>`;
    return;
  }
  $("feedbackTable").innerHTML = rows.map(f => `<tr>
    ${isAdmin ? `<td>${f.id}</td><td>${escapeHtml(f.studentName)}</td><td>${escapeHtml(f.usn)}</td>` : ""}
    <td>${escapeHtml(f.teacherName)}</td>
    <td>${escapeHtml(f.subject)}</td>
    <td>${starsHtml(overallRating(f))}</td>
    <td class="comment-cell" title="${escapeHtml(f.comments)}">${escapeHtml(f.comments)}</td>
    <td>${formatDate(f.date)}</td>
    <td><div class="actions">
      <button class="btn btn-sm btn-view" data-act="view" data-id="${f.id}">View</button>
      ${isAdmin ? `<button class="btn btn-sm btn-edit" data-act="edit" data-id="${f.id}">Edit</button>
      <button class="btn btn-sm btn-delete" data-act="delete" data-id="${f.id}">Delete</button>` : ""}
    </div></td></tr>`).join("");
}

function openModal(title, html) { $("modalTitle").textContent = title; $("modalBody").innerHTML = html; $("modalBg").classList.add("open"); }
function closeModal() { $("modalBg").classList.remove("open"); $("modalBody").innerHTML = ""; }

async function viewFeedback(id) {
  let f = null;
  try { f = await DataService.getFeedbackById(id); } catch (err) { toast(err.message, "error"); return; }
  if (!f) { toast("Feedback record not found.", "error"); return; }
  openModal("Feedback #" + f.id, `<dl class="detail-grid">
    <dt>Student Name</dt><dd>${escapeHtml(f.studentName)}</dd>
    <dt>USN / Student ID</dt><dd>${escapeHtml(f.usn)}</dd>
    <dt>Department</dt><dd>${escapeHtml(f.department)}</dd>
    <dt>Semester</dt><dd>${escapeHtml(f.semester)}</dd>
    <dt>Teacher</dt><dd>${escapeHtml(f.teacherName)}</dd>
    <dt>Subject</dt><dd>${escapeHtml(f.subject)}</dd>
    <dt>Teaching Quality</dt><dd>${starsHtml(f.teachingRating)} (${f.teachingRating}/5)</dd>
    <dt>Communication</dt><dd>${starsHtml(f.communicationRating)} (${f.communicationRating}/5)</dd>
    <dt>Punctuality</dt><dd>${starsHtml(f.punctualityRating)} (${f.punctualityRating}/5)</dd>
    <dt>Overall Rating</dt><dd><strong>${overallRating(f).toFixed(1)} / 5</strong></dd>
    <dt>Comments</dt><dd>${escapeHtml(f.comments)}</dd>
    <dt>Date</dt><dd>${formatDate(f.date)}</dd>
  </dl>
  <div class="form-actions"><button class="btn btn-outline" type="button" onclick="closeModal()">Close</button></div>`);
}

async function editFeedback(id) {
  let f = null;
  try { f = await DataService.getFeedbackById(id); } catch (err) { toast(err.message, "error"); return; }
  if (!f) { toast("Feedback record not found.", "error"); return; }
  openModal("Edit Feedback #" + f.id, `<form id="editForm" novalidate>${feedbackFormHtml("ef", "Save Changes")}</form>`);
  // Keep the original teacher selectable even if that teacher was later deleted
  if (!teacherCache.some(t => t.id === f.teacherId)) {
    teacherCache = [...teacherCache, { id: f.teacherId, name: f.teacherName, subjects: [f.subject], _removed: true }];
  }
  fillTeacherSelect("ef", f.teacherId);
  fillSubjectSelect("ef", f.subject);
  $("ef-studentName").value = f.studentName;
  $("ef-usn").value = f.usn;
  $("ef-department").value = f.department;
  $("ef-semester").value = f.semester;
  $("ef-comments").value = f.comments;
  RATING_FIELDS.forEach(([n]) => { const r = $(`ef-${n}-${f[n]}`); if (r) r.checked = true; });
  $("ef-teacherId").addEventListener("change", () => fillSubjectSelect("ef"));
  const form = $("editForm");
  form.querySelector('button[type="reset"]').textContent = "Cancel";
  form.addEventListener("reset", e => { e.preventDefault(); closeModal(); });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const data = readFeedbackForm("ef");
    if (!validateFeedback("ef", data)) { toast("Please fix the highlighted fields.", "error"); return; }
    try {
      await DataService.updateFeedback(id, data);
      closeModal();
      toast("Feedback #" + id + " updated.");
      renderAdmin();
    } catch (err) { toast("Could not update feedback: " + err.message, "error"); }
  });
}

async function deleteFeedback(id) {
  if (!confirm("Delete feedback #" + id + "? This cannot be undone.")) return;
  try {
    await DataService.deleteFeedback(id);
    toast("Feedback #" + id + " deleted.");
    renderAdmin();
  } catch (err) { toast("Could not delete feedback: " + err.message, "error"); }
}

/* =====================================================================
   5. TEACHER MANAGEMENT
   ===================================================================== */
async function renderTeachers() {
  try { teacherCache = await DataService.getAllTeachers(); }
  catch (err) { toast("Could not load teachers: " + err.message, "error"); return; }
  if (!teacherCache.length) {
    $("teacherTable").innerHTML = '<tr><td colspan="6" class="empty">No teachers yet. Add one using the form.</td></tr>';
    return;
  }
  $("teacherTable").innerHTML = teacherCache.map(t => `<tr>
    <td>${t.id}</td>
    <td>${escapeHtml(t.name)}</td>
    <td>${escapeHtml(t.department)}</td>
    <td>${escapeHtml(t.college || "")}</td>
    <td>${t.subjects.map(s => `<span class="tag">${escapeHtml(s)}</span>`).join("")}</td>
    <td><div class="actions">
      <button class="btn btn-sm btn-edit" data-tact="edit" data-id="${t.id}">Edit</button>
      <button class="btn btn-sm btn-delete" data-tact="delete" data-id="${t.id}">Delete</button>
    </div></td></tr>`).join("");
}

function resetTeacherForm() {
  $("teacherForm").reset();
  $("teacherId").value = "";
  $("teacherFormTitle").textContent = "Add Teacher";
  $("teacherSubmit").textContent = "Add Teacher";
  $("teacherCancel").style.display = "none";
  ["tName", "tDept", "tCollege", "tSubjects"].forEach(k => { $(k).classList.remove("invalid"); $("err-" + k).textContent = ""; });
}

function setupTeacherForm() {
  $("teacherForm").addEventListener("submit", async e => {
    e.preventDefault();
    const id = Number($("teacherId").value) || 0;
    const data = {
      name: $("tName").value.trim(),
      department: $("tDept").value.trim(),
      college: $("tCollege").value.trim(),
      subjects: [...new Set($("tSubjects").value.split(",").map(s => s.trim()).filter(Boolean))]
    };
    const errors = {};
    if (!data.name) errors.tName = "Teacher name is required.";
    else if (teacherCache.some(t => t.id !== id && t.name.toLowerCase() === data.name.toLowerCase())) errors.tName = "A teacher with this name already exists.";
    if (!data.department) errors.tDept = "Department is required.";
    if (!data.subjects.length) errors.tSubjects = "Add at least one subject.";
    ["tName", "tDept", "tCollege", "tSubjects"].forEach(k => { $("err-" + k).textContent = errors[k] || ""; $(k).classList.toggle("invalid", !!errors[k]); });
    if (Object.keys(errors).length) { toast("Please fix the highlighted fields.", "error"); return; }

    try {
      if (id) { await DataService.updateTeacher(id, data); toast("Teacher updated."); }
      else { await DataService.createTeacher(data); toast("Teacher added."); }
      resetTeacherForm();
      renderTeachers();
    } catch (err) { toast("Could not save teacher: " + err.message, "error"); }
  });
  $("teacherCancel").addEventListener("click", resetTeacherForm);
}

function editTeacher(id) {
  const t = teacherCache.find(x => x.id === id);
  if (!t) return;
  $("teacherId").value = t.id;
  $("tName").value = t.name;
  $("tDept").value = t.department;
  $("tCollege").value = t.college || "";
  $("tSubjects").value = t.subjects.join(", ");
  $("teacherFormTitle").textContent = "Edit Teacher #" + t.id;
  $("teacherSubmit").textContent = "Save Changes";
  $("teacherCancel").style.display = "inline-block";
  $("tName").focus();
}

async function deleteTeacher(id) {
  const t = teacherCache.find(x => x.id === id);
  if (!t || !confirm(`Delete teacher "${t.name}"? Existing feedback for this teacher will be kept.`)) return;
  try {
    await DataService.deleteTeacher(id);
    if (Number($("teacherId").value) === id) resetTeacherForm();
    toast("Teacher deleted.");
    renderTeachers();
  } catch (err) { toast("Could not delete teacher: " + err.message, "error"); }
}

/* =====================================================================
   6. NAVIGATION (hash-based pages) + EVENT WIRING
   ===================================================================== */
function showAuthMode(registering) {
  $("loginForm").hidden = registering;
  $("registerForm").hidden = !registering;
  $("authTitle").textContent = registering ? "Create your account" : "Welcome to Campus Voice";
  $("authSubtitle").textContent = registering
    ? "Register as a student or teacher to continue."
    : "Sign in to continue or create a student or teacher account.";
}

function updateRegistrationFields() {
  const isStudent = $("registerRole").value === "student";
  $("studentIdField").hidden = !isStudent;
  $("semesterField").hidden = !isStudent;
  $("registerStudentId").required = isStudent;
  $("registerSemester").required = isStudent;
}

function roleHome() {
  return currentUser.role === "student" ? "feedback" : "admin";
}

function renderNavigation() {
  const links = $("navLinks");
  links.innerHTML = "";
  const pages = currentUser.role === "admin"
    ? [["admin", "Dashboard"], ["teachers", "Teachers"]]
    : currentUser.role === "teacher" ? [["admin", "My feedback"]] : [];
  pages.forEach(([page, label]) => {
    const link = document.createElement("a");
    link.href = "#" + page;
    link.dataset.page = page;
    link.textContent = label;
    links.appendChild(link);
  });
  links.hidden = currentUser.role === "student";
  document.querySelector(".brand").hidden = currentUser.role === "student";
  $("logoutButton").hidden = false;
  document.querySelector("footer").hidden = currentUser.role === "student";
  document.body.dataset.role = currentUser.role;
}

function setupAuth() {
  $("showRegister").addEventListener("click", () => showAuthMode(true));
  $("showLogin").addEventListener("click", () => showAuthMode(false));
  $("registerRole").addEventListener("change", updateRegistrationFields);
  $("loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const result = await api("POST", "/auth/login", {
        email: $("loginEmail").value.trim(),
        password: $("loginPassword").value
      });
      currentUser = result.user;
      location.hash = roleHome();
      await showPage();
    } catch (err) {
      toast("Could not sign in: " + err.message, "error");
    }
  });
  $("registerForm").addEventListener("submit", async event => {
    event.preventDefault();
    const role = $("registerRole").value;
    try {
      const result = await api("POST", "/auth/register", {
        role,
        name: $("registerName").value.trim(),
        email: $("registerEmail").value.trim(),
        password: $("registerPassword").value,
        department: $("registerDepartment").value.trim(),
        college: $("registerCollege").value.trim(),
        studentId: $("registerStudentId").value.trim(),
        semester: $("registerSemester").value
      });
      currentUser = result.user;
      $("registerForm").reset();
      location.hash = roleHome();
      await showPage();
    } catch (err) {
      toast("Could not create account: " + err.message, "error");
    }
  });
  $("logoutButton").addEventListener("click", async () => {
    try {
      await api("POST", "/auth/logout");
      currentUser = null;
      document.body.dataset.role = "";
      $("logoutButton").hidden = true;
      $("navLinks").hidden = true;
      $("navLinks").innerHTML = "";
      document.querySelector(".brand").hidden = false;
      document.querySelector("footer").hidden = false;
      showAuthMode(false);
      location.hash = "auth";
      await showPage();
    } catch (err) {
      toast("Could not sign out: " + err.message, "error");
    }
  });
  updateRegistrationFields();
}

async function showPage() {
  const requested = (location.hash || "#auth").slice(1);
  const allowed = !currentUser ? ["auth"]
    : currentUser.role === "student" ? ["feedback"]
      : currentUser.role === "teacher" ? ["admin"]
        : ["admin", "teachers"];
  const valid = allowed.includes(requested) ? requested : (currentUser ? roleHome() : "auth");
  if (requested !== valid) {
    location.hash = valid;
    return;
  }
  if (currentUser) renderNavigation();
  else {
    $("navLinks").hidden = true;
    $("logoutButton").hidden = true;
    document.querySelector("footer").hidden = false;
  }
  document.querySelectorAll(".page").forEach(p => p.classList.toggle("active", p.id === "page-" + valid));
  document.querySelectorAll(".nav-links a").forEach(a => a.classList.toggle("active", a.dataset.page === valid));
  window.scrollTo(0, 0);
  if (valid === "feedback") {
    try { teacherCache = await DataService.getAllTeachers(); } catch (err) { toast("Could not load teachers: " + err.message, "error"); }
    const keep = Number($("sf-teacherId").value), keepS = $("sf-subject").value;
    fillTeacherSelect("sf", keep);
    fillSubjectSelect("sf", teacherCache.some(t => t.id === keep) ? keepS : "");
    if (!teacherCache.length) toast("No teachers available yet. Ask the admin to add teachers first.", "error");
  }
  if (valid === "admin") renderAdmin();
  if (valid === "teachers") renderTeachers();
}

document.addEventListener("DOMContentLoaded", async () => {
  setupAuth();
  setupStudentForm();
  setupTeacherForm();

  $("searchInput").addEventListener("input", renderFeedbackTable);
  $("filterTeacher").addEventListener("change", renderFeedbackTable);
  $("filterSubject").addEventListener("change", renderFeedbackTable);
  $("clearFilters").addEventListener("click", () => {
    $("searchInput").value = ""; $("filterTeacher").value = ""; $("filterSubject").value = "";
    renderFeedbackTable();
  });

  $("feedbackTable").addEventListener("click", e => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const id = Number(btn.dataset.id);
    if (btn.dataset.act === "view") viewFeedback(id);
    if (btn.dataset.act === "edit") editFeedback(id);
    if (btn.dataset.act === "delete") deleteFeedback(id);
  });
  $("teacherTable").addEventListener("click", e => {
    const btn = e.target.closest("button[data-tact]");
    if (!btn) return;
    const id = Number(btn.dataset.id);
    if (btn.dataset.tact === "edit") editTeacher(id);
    if (btn.dataset.tact === "delete") deleteTeacher(id);
  });

  $("modalClose").addEventListener("click", closeModal);
  $("modalBg").addEventListener("click", e => { if (e.target === $("modalBg")) closeModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

  window.addEventListener("hashchange", showPage);
  try {
    const result = await api("GET", "/auth/me");
    currentUser = result.user;
  } catch (err) {
    $("authSubtitle").textContent = "The secure sign-in service is unavailable. Start the Flask server, then reload this page.";
    $("loginForm").querySelectorAll("input, button").forEach(control => { control.disabled = true; });
    $("registerForm").querySelectorAll("input, select, button").forEach(control => { control.disabled = true; });
  }
  if (currentUser) {
    renderNavigation();
    if (!location.hash || location.hash === "#auth" || location.hash === "#home") location.hash = roleHome();
  }
  await showPage();
});
