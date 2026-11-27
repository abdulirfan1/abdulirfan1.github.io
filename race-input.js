/* Keyboard input belongs only to the focused track. Touch pads share the same inputs. */
function createRaceInput(scene, pads, { enabled, onExit }) {
  const bindings = new Map([
    ['w', 'throttle'], ['arrowup', 'throttle'], ['s', 'brake'], ['arrowdown', 'brake'],
    ['a', 'left'], ['arrowleft', 'left'], ['d', 'right'], ['arrowright', 'right']
  ]);
  const keys = new Map();
  const pointers = new Map();
  const buttons = [...pads.querySelectorAll('[data-race-input]')];
  let toggleDRS = false;

  scene.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.target !== scene || document.activeElement !== scene) return;
    if (event.key === 'Escape' && onExit()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!enabled()) return;
    const key = event.key.toLowerCase();
    if (bindings.has(key)) {
      event.preventDefault();
      keys.set(key, bindings.get(key));
    } else if (key === ' ') {
      event.preventDefault();
      if (!event.repeat) toggleDRS = true;
    }
  });

  scene.addEventListener('keyup', event => {
    if (keys.delete(event.key.toLowerCase())) event.preventDefault();
  });

  for (const button of buttons) {
    const action = button.dataset.raceInput;
    button.addEventListener('pointerdown', event => {
      if (!enabled() || event.button !== 0) return;
      event.preventDefault();
      scene.focus({ preventScroll: true });
      button.setPointerCapture(event.pointerId);
      if (action === 'drs') toggleDRS = true;
      pointers.set(event.pointerId, action);
      button.dataset.held = '';
    });
    function release(event) {
      pointers.delete(event.pointerId);
      if (![...pointers.values()].includes(action)) delete button.dataset.held;
    }
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
  }

  function clear() {
    keys.clear();
    pointers.clear();
    toggleDRS = false;
    buttons.forEach(button => { delete button.dataset.held; });
  }

  function read() {
    const held = [...keys.values(), ...pointers.values()];
    const input = {
      throttle: Number(held.includes('throttle')),
      brake: Number(held.includes('brake')),
      steer: Number(held.includes('right')) - Number(held.includes('left')),
      toggleDRS
    };
    toggleDRS = false;
    return input;
  }

  return { read, clear };
}
