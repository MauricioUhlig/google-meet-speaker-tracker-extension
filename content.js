
class SpeakerTracker {
  constructor() {
    this.talkedParticipants = new Set()
    this.participantData = new Map()
    this.init()
  }

  init() {
    this.loadData()
    this.setupEventListeners()
    this.observeParticipants()

    // Listen for messages from popup
    window.chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === "getParticipants") {
        sendResponse({
          talked: Array.from(this.talkedParticipants),
          all: Array.from(this.participantData.values()),
        })
      } else if (request.action === "clearAll") {
        this.clearAllMarks()
        sendResponse({ success: true })
      }
    })

    // Handle tab visibility changes
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        // Page became visible, reapply markers
        setTimeout(() => {
          this.loadData()
          this.updateParticipantList()
          this.applyVisualMarkers()
        }, 500)
      }
    })

    // Handle window focus
    window.addEventListener("focus", () => {
      setTimeout(() => {
        this.loadData()
        this.updateParticipantList()
        this.applyVisualMarkers()
      }, 500)
    })

    // Periodic check to ensure markers stay applied
    setInterval(() => {
      if (!document.hidden) {
        this.applyVisualMarkers()
      }
    }, 2000)
  }

  loadData() {
    // Load from sessionStorage (persists while page is open)
    const saved = sessionStorage.getItem("speakerTracker")
    if (saved) {
      const data = JSON.parse(saved)
      this.talkedParticipants = new Set(data.talked || [])
      this.participantData = new Map(data.participants || [])
    }
  }

  saveData() {
    if (this.participantData.size === 0) {
      console.log("No participants to save")
      return
    }
    const data = {
      talked: Array.from(this.talkedParticipants),
      participants: Array.from(this.participantData.entries()),
    }
    sessionStorage.setItem("speakerTracker", JSON.stringify(data))
  }

  setupEventListeners() {
    document.addEventListener(
      "click",
      (e) => {
        const participantCard = e.target.closest(".oZRSLe")
        if (participantCard) {
          e.preventDefault()
          e.stopPropagation()
          this.toggleParticipant(participantCard)
        }
      },
      true,
    )
  }

  observeParticipants() {

    // Re-apply styles when DOM changes (for dynamic content)
    let debounceTimeout = null;

    const observer = new MutationObserver((mutations) => {
      let shouldReapply = false;

      mutations.forEach((mutation) => {
        if (mutation.type === "childList" && mutation.addedNodes.length > 0) {
          shouldReapply = true;
        }
      });

      if (shouldReapply) {
        // Debounce: wait 1 second after the last mutation before applying styles
        clearTimeout(debounceTimeout);
        debounceTimeout = setTimeout(() => {
          this.updateParticipantList()
          this.applyVisualMarkers()
        }, 500)
      }
    })

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    })

    // Initial update
    this.updateParticipantList()
    this.applyVisualMarkers()
  }

  updateParticipantList() {
    const participantCards = document.querySelectorAll(".oZRSLe")
    const currentParticipants = new Map()

    // First, collect all current participants by name
    participantCards.forEach((card) => {
      // Look for the participant name in the specific location within the card structure
      // The name is typically in the bottom area of the card
      const nameContainer = card.querySelector(".ZY8hPc .Djiqwe .LqxiJe .OFfHfd .XEazBc .notranslate")

      // Alternative selectors in case the structure varies
      let name = null
      if (nameContainer && nameContainer.textContent.trim()) {
        name = nameContainer.textContent.trim()
      } else {
        // Fallback: look for name in tooltip or other locations
        const tooltipElement = card.querySelector("[data-tooltip-id]")
        if (tooltipElement) {
          const tooltipId = tooltipElement.getAttribute("data-tooltip-id")
          const tooltip = document.getElementById(tooltipId)
          if (
            tooltip &&
            tooltip.textContent.trim() &&
            !tooltip.textContent.includes("keep_") &&
            !tooltip.textContent.includes("frame_") &&
            !tooltip.textContent.includes("mic_")
          ) {
            name = tooltip.textContent.trim()
          }
        }

        // Another fallback: look for aria-label with person's name
        const ariaLabelElement = card.querySelector("[aria-label*='microphone'], [aria-label*='Mute']")
        if (ariaLabelElement && !name) {
          const ariaLabel = ariaLabelElement.getAttribute("aria-label")
          if (ariaLabel && ariaLabel.includes("Mute") && ariaLabel.includes("microphone")) {
            // Extract name from "Mute [Name]'s microphone"
            const match = ariaLabel.match(/Mute (.+)'s microphone/)
            if (match) {
              name = match[1]
            }
          }
        }
      }

      // Filter out non-name text (icons, buttons, etc.)
      if (this.isValidName(name)) {
        const participantId = card.getAttribute("data-participant-id") || this.generateId(name)

        // Use name as the key for deduplication
        currentParticipants.set(name, {
          id: participantId,
          name: name,
          element: card,
        })
      }
    })
    if (currentParticipants.size === 0) {
      console.log("No valid participants found")
      return
    }
    // Update participantData with current participants, avoiding duplicates
    // First, remove participants who are no longer in the meeting
    const currentNames = new Set(currentParticipants.keys())
    for (const [id, participant] of this.participantData.entries()) {
      if (!currentNames.has(participant.name)) {
        this.participantData.delete(id)
        // Also remove from talked list if they left
        this.talkedParticipants.delete(id)
      }
    }

    // Then add/update current participants
    for (const [name, participant] of currentParticipants.entries()) {
      // Check if we already have this participant by name
      let existingId = null
      for (const [id, existingParticipant] of this.participantData.entries()) {
        if (existingParticipant.name === name) {
          existingId = id
          break
        }
      }

      if (existingId) {
        // Update existing participant's element reference
        this.participantData.set(existingId, {
          ...this.participantData.get(existingId),
          element: participant.element,
        })
      } else {
        // Add new participant
        this.participantData.set(participant.id, participant)
      }
    }

    this.saveData()
  }

  generateId(name) {
    return `participant_${name.replace(/\s+/g, "_").toLowerCase()}_${Date.now()}`
  }

  toggleParticipant(card) {
    // Use the same name detection logic as updateParticipantList
    const nameContainer = card.querySelector(".ZY8hPc .Djiqwe .LqxiJe .OFfHfd .XEazBc .notranslate")

    let name = null
    if (nameContainer && nameContainer.textContent.trim()) {
      name = nameContainer.textContent.trim()
    } else {
      // Fallback: look for name in tooltip or other locations
      const tooltipElement = card.querySelector("[data-tooltip-id]")
      if (tooltipElement) {
        const tooltipId = tooltipElement.getAttribute("data-tooltip-id")
        const tooltip = document.getElementById(tooltipId)
        if (
          tooltip &&
          tooltip.textContent.trim() &&
          !tooltip.textContent.includes("keep_") &&
          !tooltip.textContent.includes("frame_") &&
          !tooltip.textContent.includes("mic_")
        ) {
          name = tooltip.textContent.trim()
        }
      }

      // Another fallback: look for aria-label with person's name
      const ariaLabelElement = card.querySelector("[aria-label*='microphone'], [aria-label*='Mute']")
      if (ariaLabelElement && !name) {
        const ariaLabel = ariaLabelElement.getAttribute("aria-label")
        if (ariaLabel && ariaLabel.includes("Mute") && ariaLabel.includes("microphone")) {
          // Extract name from "Mute [Name]'s microphone"
          const match = ariaLabel.match(/Mute (.+)'s microphone/)
          if (match) {
            name = match[1]
          }
        }
      }
    }

    if (!this.isValidName(name)) {
      console.log("Could not find valid participant name for card:", card)
      return
    }

    // Find participant by name to handle duplicates properly
    let participantId = null
    for (const [id, participant] of this.participantData.entries()) {
      if (participant.name === name) {
        participantId = id
        break
      }
    }

    // If not found, create new entry
    if (!participantId) {
      participantId = card.getAttribute("data-participant-id") || this.generateId(name)
      this.participantData.set(participantId, {
        id: participantId,
        name: name,
        element: card,
      })
    }

    if (this.talkedParticipants.has(participantId)) {
      // Unmark
      this.talkedParticipants.delete(participantId)
      card.classList.remove("speaker-tracker-talked")
      this.showNotification(`${name} unmarked`, "unmarked")
    } else {
      // Mark as talked
      this.talkedParticipants.add(participantId)
      card.classList.add("speaker-tracker-talked")
      this.showNotification(`${name} marked as talked`)
    }

    this.saveData()
  }

  applyVisualMarkers() {
    const participantCards = document.querySelectorAll(".oZRSLe")

    participantCards.forEach((card) => {
      // Use the same name detection logic
      const nameContainer = card.querySelector(".ZY8hPc .Djiqwe .LqxiJe .OFfHfd .XEazBc .notranslate")

      let name = null
      if (nameContainer && nameContainer.textContent.trim()) {
        name = nameContainer.textContent.trim()
      } else {
        // Fallback methods...
        const ariaLabelElement = card.querySelector("[aria-label*='microphone'], [aria-label*='Mute']")
        if (ariaLabelElement) {
          const ariaLabel = ariaLabelElement.getAttribute("aria-label")
          if (ariaLabel && ariaLabel.includes("Mute") && ariaLabel.includes("microphone")) {
            const match = ariaLabel.match(/Mute (.+)'s microphone/)
            if (match) {
              name = match[1]
            }
          }
        }
      }

      if (this.isValidName(name)) {
        // Find participant by name
        let participantId = null
        for (const [id, participant] of this.participantData.entries()) {
          if (participant.name === name) {
            participantId = id
            break
          }
        }

        if (participantId && this.talkedParticipants.has(participantId)) {
          card.classList.add("speaker-tracker-talked")
        } else {
          card.classList.remove("speaker-tracker-talked")
        }
      }
    })

  }

  showNotification(message, type = "") {
    const notification = document.createElement("div")
    notification.className = `speaker-tracker-notification ${type}`
    notification.textContent = message

    document.body.appendChild(notification)

    setTimeout(() => {
      notification.remove()
    }, 2000)
  }

  clearAllMarks() {
    this.talkedParticipants.clear()
    document.querySelectorAll(".speaker-tracker-talked").forEach((card) => {
      card.classList.remove("speaker-tracker-talked")
    })
    this.saveData()
    this.showNotification("All marks cleared")
  }

  isValidName(name) {
    return name &&
      !name.includes("keep_") &&
      !name.includes("frame_") &&
      !name.includes("mic_") &&
      !name.includes("more_vert") &&
      !name.includes("Pin") &&
      !name.includes("Unpin") &&
      !name.includes("Mute") &&
      !name.includes("More options") &&
      name.length > 1
  }
}

// Initialize when page loads
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    new SpeakerTracker()
  })
} else {
  new SpeakerTracker()
}

