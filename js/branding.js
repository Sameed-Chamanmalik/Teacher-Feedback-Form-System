document.addEventListener("DOMContentLoaded", () => {
  const note = document.getElementById("storageNote");
  if (note && location.protocol.startsWith("http")) {
    note.textContent = "Connected to the Python Flask API. Data is saved in the SQLite database.";
  } else if (note) {
    note.textContent = "Offline mode: data is saved in this browser's localStorage. Run the Python Flask app for shared database storage.";
  }
});
