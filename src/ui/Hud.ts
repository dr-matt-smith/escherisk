/**
 * The HTML over the scene (see public/index.html): the info panel at the top left, and the buttons at the
 * top right. In AR on a phone, the browser shows this same HTML over the camera view.
 */
export class Hud {
  private readonly statusEl = Hud.element("status");
  private readonly nextLevelButton = Hud.element("next-level");
  private readonly levelList = Hud.element("level-list");
  private readonly cogHint = Hud.element("cog-hint");
  private readonly graphCheckbox = Hud.element("show-graph") as HTMLInputElement;
  private readonly gameComplete = Hud.element("game-complete");
  private levelButtons: HTMLButtonElement[] = [];

  /** The element that holds all the HTML, for the WebXR DOM overlay. */
  readonly overlay = Hud.element("overlay");

  private static element(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`public/index.html has no element with id "${id}"`);
    return el;
  }

  /**
   * Shows a message in the info panel, in up to two lines: a "\n" in the text starts the second line, so
   * each sentence can have a line of its own. `highlight` colours it, for "the paths line up".
   */
  showStatus(text: string, highlight: boolean): void {
    if (this.statusEl.textContent !== text) this.statusEl.textContent = text;
    this.statusEl.classList.toggle("highlight", highlight);
  }

  /**
   * Shows the "next level" button with this label, or hides it with null. Hidden, it still keeps its
   * space, so the other buttons never move.
   */
  showNextLevel(label: string | null): void {
    this.nextLevelButton.classList.toggle("unavailable", label === null);
    if (label !== null) this.nextLevelButton.textContent = label;
  }

  /**
   * Adds a numbered button to the controls panel for each level, given the levels' names. Clicking one
   * calls `onPick` with its index (0 for level 1).
   */
  showLevelList(names: readonly string[], onPick: (index: number) => void): void {
    this.levelButtons.forEach((button) => button.remove());
    this.levelButtons = names.map((name, index) => {
      const button = document.createElement("button");
      button.textContent = String(index + 1);
      button.title = `Level ${index + 1}: ${name}`;
      button.addEventListener("click", () => onPick(index));
      this.levelList.appendChild(button);
      return button;
    });
  }

  /** Marks the button of the level being played. */
  markLevel(index: number): void {
    this.levelButtons.forEach((button, i) => button.classList.toggle("current", i === index));
  }

  /** Shows a tip under the status (for a level with a turning part), or hides it with null. */
  showTip(text: string | null): void {
    this.cogHint.hidden = text === null;
    this.cogHint.textContent = text ?? "";
  }

  /** Ticks or clears the Show graph checkbox (for the G key). */
  showGraphOn(on: boolean): void {
    this.graphCheckbox.checked = on;
  }

  /** Calls `handler` with the new state whenever the player ticks or clears the Show graph checkbox. */
  onGraphToggle(handler: (on: boolean) => void): void {
    this.graphCheckbox.addEventListener("change", () => handler(this.graphCheckbox.checked));
  }

  /** Shows or hides the "Game Complete" message in the middle of the screen. */
  showGameComplete(show: boolean): void {
    this.gameComplete.hidden = !show;
  }

  /** Calls `handler` when the button with this id is clicked. */
  onButton(
    id: "turn-left" | "turn-right" | "reset" | "next-level" | "place-again",
    handler: () => void,
  ): void {
    Hud.element(id).addEventListener("click", handler);
  }

  /** Shows the controls for the current mode: on screen, in VR, or in AR. */
  setMode(inXR: boolean, inAR: boolean): void {
    document.body.classList.toggle("in-xr", inXR);
    document.body.classList.toggle("in-ar", inAR);
  }
}
