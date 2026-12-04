import { requestExpandedMode } from "@devvit/web/client"

document.getElementById("play")?.addEventListener("click", (event) => {
  try {
    requestExpandedMode(event, "game")
  } catch (error) {
    console.error("Failed to open SimCity:", error)
  }
})
