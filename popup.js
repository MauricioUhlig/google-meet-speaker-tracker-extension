class PopupManager {
  constructor() {
    this.init()
  }

  async init() {
    await this.loadData()
    this.setupEventListeners()
  }

  setupEventListeners() {
    document.getElementById("refresh").addEventListener("click", () => {
      this.loadData()
    })

    document.getElementById("clearAll").addEventListener("click", () => {
      this.clearAll()
    })
  }

  async loadData() {
    try {
      const [tab] = await window.chrome.tabs.query({ active: true, currentWindow: true })

      if (!tab.url.includes("meet.google.com")) {
        this.showError("Please open Google Meet to use this extension")
        return
      }

      const response = await window.chrome.tabs.sendMessage(tab.id, { action: "getParticipants" })
      this.updateUI(response)
    } catch (error) {
      console.error("Error loading data:", error)
      this.showError("Error loading data. Make sure you're on a Google Meet page.")
    }
  }

  async clearAll() {
    try {
      const [tab] = await window.chrome.tabs.query({ active: true, currentWindow: true })
      await window.chrome.tabs.sendMessage(tab.id, { action: "clearAll" })
      await this.loadData() // Refresh data
    } catch (error) {
      console.error("Error clearing data:", error)
    }
  }

  updateUI(data) {
    if (!data) return

    const { talked, all } = data
    const talkedSet = new Set(talked)

    // Update stats
    document.getElementById("talkedCount").textContent = talked.length
    document.getElementById("totalCount").textContent = all.length

    // Update talked list
    const talkedList = document.getElementById("talkedList")
    const talkedParticipants = all.filter((p) => talkedSet.has(p.id))

    if (talkedParticipants.length === 0) {
      talkedList.innerHTML = '<div class="empty-state">No one marked as talked yet</div>'
    } else {
      talkedList.innerHTML = talkedParticipants
        .map(
          (p) => `
          <div class="participant-item talked">
            <div class="talked-icon"></div>
            ${this.escapeHtml(p.name)}
          </div>
        `,
        )
        .join("")
    }

    // Update not talked list
    const notTalkedList = document.getElementById("notTalkedList")
    const notTalkedParticipants = all.filter((p) => !talkedSet.has(p.id))

    if (notTalkedParticipants.length === 0) {
      notTalkedList.innerHTML = '<div class="empty-state">Everyone has talked!</div>'
    } else {
      notTalkedList.innerHTML = notTalkedParticipants
        .map(
          (p) => `
          <div class="participant-item">
            <div class="not-talked-icon"></div>
            ${this.escapeHtml(p.name)}
          </div>
        `,
        )
        .join("")
    }
  }

  showError(message) {
    document.body.innerHTML = `
      <div class="empty-state">
        <strong>Error:</strong><br>
        ${message}
      </div>
    `
  }

  escapeHtml(text) {
    const div = document.createElement("div")
    div.textContent = text
    return div.innerHTML
  }
}

// Initialize popup
new PopupManager()
