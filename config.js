// The two Firebase values below (see README.md) are not secret:
// the votes are protected by database.rules.json and the Madrihim password.
window.VOTE_CONFIG = {
  databaseURL: "https://vote-president-469cd-default-rtdb.europe-west1.firebasedatabase.app",
  apiKey: "AIzaSyCJDkh0usAAvYzBdu7JwDpmjiVDYUvYOVo",
  madrihimEmail: "madrihim@example.com",
  // Changing a name here? Change it in database.rules.json too.
  kvoutsot: ["Nesharim", "Giborim", "Menatschim", "Tzionim", "Nahshon", "Tothanim"],
  candidates: ["Ofir", "Liam"]
};
