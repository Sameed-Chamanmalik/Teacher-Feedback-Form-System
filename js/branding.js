document.addEventListener("DOMContentLoaded", () => {
  const note = document.getElementById("storageNote");
  if (note && location.protocol.startsWith("http")) {
    note.textContent = "Sign in with a student, teacher, or administrator account to continue.";
  } else if (note) {
    note.textContent = "Start the Python Flask app to use secure sign-in and shared feedback storage.";
  }
});
