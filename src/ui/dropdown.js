import '../styles/dropdown.css';

let serial = 0;

// Keep the existing value/change contract for the delegated game controls.
class GameDropdown extends HTMLElement {
  connectedCallback() {
    if (this.menu) return;
    const options = [...this.querySelectorAll('option')];
    const selected = Math.max(0, options.findIndex(item => item.hasAttribute('selected')));
    const menu = this.menu = document.createElement('div');
    menu.id = 'choices-' + ++serial;
    menu.className = 'game-options';
    menu.popover = 'auto';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', this.getAttribute('aria-label'));
    this.tabIndex = options.length ? 0 : -1;
    this.setAttribute('role', 'combobox');
    this.setAttribute('aria-controls', menu.id);
    this.setAttribute('aria-expanded', 'false');
    this.caption = document.createElement('span');
    this.replaceChildren(this.caption, menu);
    if (!options.length) {
      this.caption.textContent = 'No options';
      this.setAttribute('aria-disabled','true');
      return;
    }
    options.forEach((option,i) => {
      const row = document.createElement('div');
      row.id = menu.id + '-' + i;
      row.dataset.value = option.value;
      row.textContent = option.textContent;
      row.setAttribute('role','option');
      row.onmousedown = event => event.preventDefault();
      row.onclick = event => { event.stopPropagation(); this.commit(i); };
      menu.append(row);
    });
    this.value = options[selected].value;
    this.onclick = event => {
      if (menu.contains(event.target)) return;
      this.focus();
      if (this.open) menu.hidePopover();
      else this.expand();
    };
    menu.onbeforetoggle = e => {
      const expanded = e.newState === 'open';
      this.setAttribute('aria-expanded',String(expanded));
      if (!expanded) {
        this.removeAttribute('aria-activedescendant');
        this.listeners?.abort();
      }
    };
    this.onkeydown = e => this.navigate(e);
    this.onblur = () => { if (this.open) menu.hidePopover(); };
  }

  disconnectedCallback() { this.listeners?.abort(); }
  get open() { return this.menu.matches(':popover-open'); }
  get value() { return this.menu.children[this.selected]?.dataset.value; }
  set value(next) {
    const index = [...this.menu.children].findIndex(row => row.dataset.value === next);
    if (index < 0) return;
    this.selected = index;
    this.caption.textContent = this.menu.children[index].textContent;
    [...this.menu.children].forEach((row,i) => row.setAttribute('aria-selected',String(i===index)));
  }

  expand() {
    const rect = this.getBoundingClientRect();
    const above = rect.top > innerHeight - rect.bottom && innerHeight - rect.bottom < 280;
    const width = Math.min(innerWidth-20, Math.max(220,rect.width));
    Object.assign(this.menu.style, {
      width: width+'px', left: Math.max(10, Math.min(rect.left,innerWidth-width-10))+'px',
      top: above ? 'auto' : rect.bottom+5+'px',
      bottom: above ? innerHeight-rect.top+5+'px' : 'auto',
      maxHeight: Math.min(330,(above ? rect.top : innerHeight-rect.bottom)-15)+'px'
    });
    this.menu.showPopover();
    this.listeners = new AbortController();
    const signal = this.listeners.signal;
    const dismiss = e => {
      if (e.target === this.menu || !this.open) return;
      // A focus scroll can arrive after the menu has already been positioned.
      if (e.type === 'scroll') {
        const current = this.getBoundingClientRect();
        if (current.top === rect.top && current.left === rect.left) return;
      }
      this.menu.hidePopover();
    };
    window.addEventListener('resize',dismiss,{signal});
    window.addEventListener('scroll',dismiss,{signal,capture:true});
    this.highlight(this.selected);
  }

  highlight(i) {
    this.active = i;
    const row = this.menu.children[i];
    this.menu.querySelector('.active')?.classList.remove('active');
    row.classList.add('active');
    this.setAttribute('aria-activedescendant',row.id);
    row.scrollIntoView({block:'nearest'});
  }

  commit(i) {
    this.menu.hidePopover();
    if (i === this.selected) return;
    this.value = this.menu.children[i].dataset.value;
    const index = [...document.querySelectorAll('game-dropdown')].indexOf(this);
    this.dispatchEvent(new Event('change',{bubbles:true}));
    // Strategy panels may replace their controls synchronously.
    if (!this.isConnected) document.querySelectorAll('game-dropdown')[index]?.focus({preventScroll:true});
  }

  navigate(e) {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.key === 'Tab') return;
    const last = this.menu.childElementCount-1;
    const key = e.key;
    if (key === 'Escape') {
      if (this.open) this.menu.hidePopover();
      return;
    }
    if (['Enter',' '].includes(key)) {
      e.preventDefault();
      return this.open ? this.commit(this.active) : this.expand();
    }
    if (!['ArrowDown','ArrowUp','Home','End'].includes(key) && key.length !== 1) return;
    e.preventDefault();
    if (!this.open) this.expand();
    if (key === 'Home') this.highlight(0);
    else if (key === 'End') this.highlight(last);
    else if (key === 'ArrowDown') this.highlight(Math.min(last,this.active+1));
    else if (key === 'ArrowUp') this.highlight(Math.max(0,this.active-1));
    else {
      this.search = (Date.now()-this.typedAt < 650 ? this.search : '')+key.toLowerCase();
      this.typedAt = Date.now();
      const match = [...this.menu.children].findIndex(row => row.textContent.trim().toLowerCase().startsWith(this.search));
      if (match >= 0) this.highlight(match);
    }
  }
}
customElements.define('game-dropdown',GameDropdown);
