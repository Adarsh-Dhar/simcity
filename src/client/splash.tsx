import { requestExpandedMode } from "@devvit/web/client"

document.getElementById("play")?.addEventListener("click", () => {
  void requestExpandedMode({} as never, "game").catch(() => {
    // Fallback: navigate to the game entrypoint URL if the API differs.
    window.location.href = "/index.html"
  })
})
