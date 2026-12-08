/* ==========================================================================
   PATH Fitness and Rehab: interactions
   ========================================================================== */

const WHATSAPP = '919633362328';

const waLink = (message) =>
  `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;

/* --------------------------------------------------------------------------
   Header, nav, scroll progress
   -------------------------------------------------------------------------- */
const header = document.getElementById('site-header');
const navToggle = document.getElementById('nav-toggle');
const mainNav = document.getElementById('main-nav');
const progressBar = document.getElementById('scroll-progress');

const onScroll = () => {
  const y = window.scrollY;
  header?.classList.toggle('is-scrolled', y > 24);

  if (!progressBar) return;
  const doc = document.documentElement;
  const max = doc.scrollHeight - window.innerHeight;
  const pct = max > 0 ? Math.min(1, y / max) : 0;
  progressBar.style.width = `${(pct * 100).toFixed(2)}%`;
};
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

const closeNav = () => {
  mainNav?.classList.remove('is-open');
  navToggle?.setAttribute('aria-expanded', 'false');
  navToggle?.setAttribute('aria-label', 'Open menu');
};

navToggle?.addEventListener('click', () => {
  if (!mainNav) return;
  const open = mainNav.classList.toggle('is-open');
  navToggle.setAttribute('aria-expanded', String(open));
  navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
});

mainNav?.querySelectorAll('a').forEach((link) =>
  link.addEventListener('click', closeNav)
);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeNav();
    closeLightbox();
  }
});
window.addEventListener('resize', () => {
  if (window.innerWidth > 900) closeNav();
});

/* Active nav link for the current page */
const navLinks = [...(mainNav?.querySelectorAll('a') ?? [])];
const currentPage = document.body.dataset.page;
if (currentPage) {
  navLinks.forEach((link) => {
    const href = (link.getAttribute('href') || '')
      .split('/')
      .pop()
      .replace(/\.html$/, '');
    const isCurrent = href === currentPage;
    link.classList.toggle('is-active', isCurrent);
    if (isCurrent) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

/* --------------------------------------------------------------------------
   Scroll reveal
   -------------------------------------------------------------------------- */
const revealEls = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );
  revealEls.forEach((el) => revealObserver.observe(el));
} else {
  revealEls.forEach((el) => el.classList.add('is-visible'));
}

/* --------------------------------------------------------------------------
   Counters
   -------------------------------------------------------------------------- */
const counters = document.querySelectorAll('[data-count]');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const runCounter = (el) => {
  const target = Number(el.dataset.count);
  const prefix = el.dataset.prefix ?? '';
  const suffix = el.dataset.suffix ?? '';
  if (reduceMotion) {
    el.textContent = `${prefix}${target}${suffix}`;
    return;
  }
  const duration = 1400;
  const start = performance.now();

  const tick = (now) => {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = `${prefix}${Math.round(target * eased)}${suffix}`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

if ('IntersectionObserver' in window) {
  const counterObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          runCounter(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.5 }
  );
  counters.forEach((el) => counterObserver.observe(el));
} else {
  counters.forEach(runCounter);
}

/* --------------------------------------------------------------------------
   Program tabs
   -------------------------------------------------------------------------- */
const tabs = [...document.querySelectorAll('.tab')];
const panels = [...document.querySelectorAll('.program-panel')];

const selectTab = (tab) => {
  tabs.forEach((t) => {
    const active = t === tab;
    t.classList.toggle('is-active', active);
    t.setAttribute('aria-selected', String(active));
    t.tabIndex = active ? 0 : -1;
  });
  panels.forEach((panel) => {
    const active = panel.dataset.panel === tab.dataset.tab;
    panel.classList.toggle('is-active', active);
    panel.hidden = !active;
  });
};

tabs.forEach((tab) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const index = tabs.indexOf(tab);
    const next =
      e.key === 'ArrowRight'
        ? tabs[(index + 1) % tabs.length]
        : tabs[(index - 1 + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });
});

/* --------------------------------------------------------------------------
   Service filters
   -------------------------------------------------------------------------- */
const filterBar = document.querySelector('.filter-bar');
if (filterBar) {
  const filterButtons = [...filterBar.querySelectorAll('.filter-btn')];
  const serviceCards = [...document.querySelectorAll('.service-grid .service-card')];

  const applyFilter = (value) => {
    filterButtons.forEach((button) => {
      const active = button.dataset.filter === value;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    serviceCards.forEach((card) => {
      card.hidden = value !== 'all' && card.dataset.category !== value;
    });
  };

  filterButtons.forEach((button) => {
    button.addEventListener('click', () => applyFilter(button.dataset.filter));
  });
}

/* --------------------------------------------------------------------------
   The PATH assessment
   -------------------------------------------------------------------------- */
const TRACKS = {
  rehab: {
    title: 'Rebuild & Move Without Pain',
    short: 'Rehab & pain',
    blurb:
      'Your body is asking for a root-cause approach, not another round of rest and painkillers. We start by understanding how you move, then rebuild strength around the areas that need it.',
    step: 'A movement assessment with a coach, followed by a rehab-informed strength plan.',
    format: 'One-on-one coaching',
    track: 'Pain-free range, load tolerance and return-to-training milestones.',
    tags: 'Pain management · Movement assessment · Strength rebuild',
  },
  strength: {
    title: 'Build Real Strength',
    short: 'Strength',
    blurb:
      'You are ready for structured loading and measurable progress. The goal is usable strength: capacity that shows up in how you move, not just numbers on a bar.',
    step: 'An assessment to set baselines, then a progressive strength program.',
    format: 'One-on-one or mini group',
    track: 'Key lifts, movement quality and week-to-week progression.',
    tags: 'Strength & conditioning · Technique · Progressive overload',
  },
  lifestyle: {
    title: 'Feel Better Every Day',
    short: 'Lifestyle',
    blurb:
      'Before chasing performance, we build a foundation: better movement, better energy, better habits. Structured, sustainable and designed around a real schedule.',
    step: 'An assessment, then a plan built around your week, not the other way around.',
    format: 'Mini group or one-on-one',
    track: 'Energy, consistency, daily movement and nutrition habits.',
    tags: 'Lifestyle performance · Nutrition · Sustainable habits',
  },
  performance: {
    title: 'Perform at Your Peak',
    short: 'Performance',
    blurb:
      'You want training that transfers to sport. We build athletic capacity around your demands: strength, power, movement quality and recovery, with performance data behind it.',
    step: 'A performance assessment and needs analysis for your sport.',
    format: 'One-on-one coaching',
    track: 'Sport-specific capacity, output, recovery and competition readiness.',
    tags: 'Athlete performance · Strength & conditioning · Recovery',
  },
  women: {
    title: "Women's Health & Hormones",
    short: "Women's health",
    blurb:
      'Training should support your hormonal and reproductive health, not ignore it. We build around PCOS/PCOD, prenatal preparation or postpartum recovery with a coordinated team.',
    step: 'An assessment with a coach, coordinated with physiotherapy where needed.',
    format: 'One-on-one coaching',
    track: 'Strength, symptoms, energy and a safe return to training.',
    tags: 'PCOS/PCOD · Prenatal · Postpartum · Hormonal health',
  },
};

const QUESTIONS = [
  {
    id: 'goal',
    question: 'What brings you to PATH today?',
    sub: 'Pick the one that fits best. There is no wrong answer.',
    options: [
      { label: 'Pain, stiffness or an old injury', scores: { rehab: 3, lifestyle: 1 } },
      { label: 'I want to get stronger and build muscle', scores: { strength: 3, performance: 1 } },
      { label: 'I feel out of shape, tired or stuck', scores: { lifestyle: 3 } },
      { label: 'Pregnancy, postpartum or hormonal health', scores: { women: 3 } },
      { label: 'I compete, or want to perform better in sport', scores: { performance: 3 } },
    ],
  },
  {
    id: 'focus',
    question: 'Where do you feel it most?',
    sub: 'This helps us understand where to start looking.',
    options: [
      { label: 'Lower back, hips or knees', scores: { rehab: 2, lifestyle: 1 } },
      { label: 'Shoulder, neck or upper back', scores: { rehab: 2, lifestyle: 1 } },
      { label: 'All over, mostly low energy', scores: { lifestyle: 2 } },
      { label: 'No specific pain, I just want to progress', scores: { strength: 2, performance: 2 } },
    ],
  },
  {
    id: 'experience',
    question: 'How would you describe your training experience?',
    sub: 'Be honest: it changes the starting point, not the potential.',
    options: [
      { label: 'Just starting out', scores: { lifestyle: 2 } },
      { label: 'On and off for a while', scores: { strength: 2, lifestyle: 1 } },
      { label: 'Consistent for 6+ months', scores: { strength: 3 } },
      { label: 'I train or compete as an athlete', scores: { performance: 3 } },
    ],
  },
  {
    id: 'days',
    question: 'How many days a week can you realistically train?',
    sub: 'Real life counts. We program for the week you actually have.',
    options: [
      { label: '1–2 days', scores: { lifestyle: 1 } },
      { label: '3 days', scores: { strength: 1 } },
      { label: '4–5 days', scores: { strength: 2, performance: 1 } },
      { label: '6+ days', scores: { performance: 2, strength: 1 } },
    ],
  },
  {
    id: 'win',
    question: 'What would make the next 3 months a win?',
    sub: 'Choose the outcome that matters most right now.',
    options: [
      { label: 'Move without pain', scores: { rehab: 3 } },
      { label: 'Get visibly stronger', scores: { strength: 3 } },
      { label: 'Lose fat and gain energy', scores: { lifestyle: 3 } },
      { label: 'Compete better or hit a personal best', scores: { performance: 3 } },
      { label: 'Hormonal balance, pregnancy or postpartum', scores: { women: 3 } },
    ],
  },
  {
    id: 'format',
    question: 'How do you prefer to train?',
    sub: 'Last one. Then we will point you to a starting line.',
    options: [
      { label: 'One-on-one attention', scores: {}, format: 'one' },
      { label: 'Small group energy', scores: {}, format: 'group' },
      { label: 'Not sure, advise me', scores: {}, format: 'unsure' },
    ],
  },
];

const quizBody = document.getElementById('quiz-body');
const quizCurrent = document.getElementById('quiz-current');
const quizTotal = document.getElementById('quiz-total');
const quizPct = document.getElementById('quiz-pct');
const quizBar = document.getElementById('quiz-bar');
const quizBack = document.getElementById('quiz-back');
const quizHint = document.getElementById('quiz-hint');

const quizState = {
  index: 0,
  answers: new Array(QUESTIONS.length).fill(null),
  scores: {},
  finished: false,
};

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

const scrollQuizIntoView = () => {
  if (window.innerWidth > 900) return;
  document.getElementById('quiz')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

const updateQuizChrome = () => {
  const total = QUESTIONS.length;
  const step = Math.min(quizState.index + 1, total);
  quizCurrent.textContent = String(step);
  quizTotal.textContent = String(total);

  const pct = quizState.finished
    ? 100
    : Math.round((quizState.index / total) * 100);
  quizPct.textContent = `${pct}%`;
  quizBar.style.width = `${pct}%`;
  quizBack.disabled = quizState.index === 0 || quizState.finished;
};

const recordAnswer = (qIndex, optionIndex) => {
  const question = QUESTIONS[qIndex];
  const option = question.options[optionIndex];

  // Revert previous score for this question, then apply the new one.
  const previous = quizState.answers[qIndex];
  if (previous !== null) {
    const prevOption = question.options[previous];
    Object.entries(prevOption.scores || {}).forEach(([key, value]) => {
      quizState.scores[key] = (quizState.scores[key] || 0) - value;
    });
  }

  quizState.answers[qIndex] = optionIndex;
  Object.entries(option.scores || {}).forEach(([key, value]) => {
    quizState.scores[key] = (quizState.scores[key] || 0) + value;
  });
};

const topTrack = () => {
  const entries = Object.entries(TRACKS).map(([key, track]) => [
    key,
    quizState.scores[key] || 0,
    track,
  ]);
  entries.sort((a, b) => b[1] - a[1]);

  // Tie-break with the first question, which is the strongest signal.
  if (entries[0][1] === entries[1][1]) {
    const primary = QUESTIONS[0].options[quizState.answers[0]];
    const primaryTrack = primary?.scores
      ? Object.entries(primary.scores).sort((a, b) => b[1] - a[1])[0]?.[0]
      : null;
    if (primaryTrack && TRACKS[primaryTrack]) return primaryTrack;
  }
  return entries[0][0];
};

const renderQuestion = () => {
  quizState.finished = false;
  updateQuizChrome();

  const q = QUESTIONS[quizState.index];
  const picked = quizState.answers[quizState.index];

  quizHint.textContent = 'Pick the answer that sounds most like you.';

  const wrapper = document.createElement('div');
  wrapper.className = 'quiz-question-wrap';

  const h3 = document.createElement('h3');
  h3.className = 'quiz-question';
  h3.id = `quiz-q-${quizState.index}`;
  h3.textContent = q.question;

  const sub = document.createElement('p');
  sub.className = 'quiz-sub';
  sub.textContent = q.sub;

  const list = document.createElement('div');
  list.className = 'quiz-options';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-labelledby', h3.id);

  q.options.forEach((option, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quiz-option';
    btn.dataset.index = String(i);
    if (picked === i) btn.classList.add('is-picked');
    btn.innerHTML = `<span class="q-key" aria-hidden="true">${LETTERS[i]}</span><span>${option.label}</span>`;
    btn.addEventListener('click', () => {
      recordAnswer(quizState.index, i);
      list.querySelectorAll('.quiz-option').forEach((el) =>
        el.classList.toggle('is-picked', el === btn)
      );
      advanceQuiz();
    });
    list.appendChild(btn);
  });

  wrapper.append(h3, sub, list);
  quizBody.replaceChildren(wrapper);

  // Keep keyboard flow sensible on step change.
  if (quizState.index > 0) {
    const first = list.querySelector('.quiz-option');
    first?.focus({ preventScroll: true });
  }
};

const advanceQuiz = () => {
  if (quizState.index < QUESTIONS.length - 1) {
    quizState.index += 1;
    renderQuestion();
    scrollQuizIntoView();
  } else {
    renderResult();
  }
};

const goBackQuiz = () => {
  if (quizState.index === 0) return;
  if (quizState.finished) {
    quizState.finished = false;
    quizState.index = QUESTIONS.length - 1;
  } else {
    quizState.index -= 1;
  }
  renderQuestion();
  scrollQuizIntoView();
};

const formatFromAnswer = () => QUESTIONS[5].options[quizState.answers[5]]?.format;

const renderResult = () => {
  quizState.finished = true;
  updateQuizChrome();
  quizHint.textContent = 'Done. Your result is ready to send.';

  const key = topTrack();
  const track = TRACKS[key];
  const preference = formatFromAnswer();

  let format = track.format;
  if (preference === 'one') format = 'One-on-one coaching';
  if (preference === 'group') format = 'Mini group (max 5 members)';
  if (preference === 'unsure') format = track.format;

  const answersSummary = QUESTIONS.slice(0, 5)
    .map((q, i) => `${q.question} → ${q.options[quizState.answers[i]].label}`)
    .join('\n');
  const formatAnswer = QUESTIONS[5].options[quizState.answers[5]].label;

  const message = [
    'Hi PATH Fitness and Rehab! I completed the PATH assessment on your website.',
    '',
    `Result: ${track.title}`,
    `Preferred format: ${formatAnswer}`,
    '',
    answersSummary,
    '',
    'Can we book an assessment?',
  ].join('\n');

  const result = document.createElement('div');
  result.className = 'quiz-result';
  result.innerHTML = `
    <p class="result-eyebrow">Your starting line</p>
    <h3 class="result-title">${track.title}</h3>
    <p class="result-copy">${track.blurb}</p>
    <dl class="result-blocks">
      <div class="result-block"><dt>First step</dt><dd>${track.step}</dd></div>
      <div class="result-block"><dt>Likely format</dt><dd>${format}</dd></div>
      <div class="result-block"><dt>What we track</dt><dd>${track.track}</dd></div>
    </dl>
    <div class="result-actions">
      <a class="btn btn-amber" href="${waLink(message)}" target="_blank" rel="noopener">
        Send this to PATH
        <span class="btn-arrow" aria-hidden="true">↗</span>
      </a>
      <button class="btn btn-ghost btn-sm" type="button" id="quiz-retake">Retake</button>
    </div>
    <button class="result-restart" type="button" id="quiz-restart">Start over</button>
  `;

  quizBody.replaceChildren(result);
  result.querySelector('#quiz-retake')?.addEventListener('click', () => {
    quizState.index = QUESTIONS.length - 1;
    quizState.finished = false;
    renderQuestion();
  });
  result.querySelector('#quiz-restart')?.addEventListener('click', resetQuiz);
  result.querySelector('.btn')?.focus({ preventScroll: true });
};

const resetQuiz = () => {
  quizState.index = 0;
  quizState.answers.fill(null);
  quizState.scores = {};
  quizState.finished = false;
  renderQuestion();
  scrollQuizIntoView();
};

quizBack?.addEventListener('click', goBackQuiz);

// Number keys 1–5 select an option for keyboard users.
document.addEventListener('keydown', (e) => {
  if (!document.activeElement?.closest('#quiz')) return;
  const n = Number(e.key);
  if (!Number.isInteger(n) || n < 1 || n > 5) return;
  const options = quizBody.querySelectorAll('.quiz-option');
  if (options[n - 1]) options[n - 1].click();
});

if (quizBody) {
  renderQuestion();
}

/* --------------------------------------------------------------------------
   Enquiry form → WhatsApp
   -------------------------------------------------------------------------- */
const enquiryForm = document.getElementById('enquiry-form');

const setError = (input, message) => {
  const field = input.closest('.field');
  const errorEl = field?.querySelector(`[data-error-for="${input.id}"]`);
  field?.classList.toggle('has-error', Boolean(message));
  if (errorEl) errorEl.textContent = message ?? '';
};

enquiryForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = enquiryForm.elements.name;
  const phone = enquiryForm.elements.phone;
  const goal = enquiryForm.elements.goal;
  const note = enquiryForm.elements.message;

  let valid = true;
  if (name.value.trim().length < 2) {
    setError(name, 'Please tell us your name.');
    valid = false;
  } else {
    setError(name, '');
  }

  const digits = phone.value.replace(/[^\d]/g, '');
  if (digits.length < 10 || digits.length > 13) {
    setError(phone, 'Enter a valid phone number.');
    valid = false;
  } else {
    setError(phone, '');
  }

  if (!valid) {
    enquiryForm.querySelector('.has-error input')?.focus();
    return;
  }

  const message = [
    'Hi PATH Fitness and Rehab! I would like to enquire.',
    '',
    `Name: ${name.value.trim()}`,
    `Phone: ${phone.value.trim()}`,
    `Looking for: ${goal.value}`,
    note.value.trim() ? `Note: ${note.value.trim()}` : null,
    '',
    'Please share the next steps.',
  ]
    .filter((line) => line !== null)
    .join('\n');

  window.open(waLink(message), '_blank', 'noopener');
});

// Clear an error as soon as the person starts correcting it.
enquiryForm?.querySelectorAll('input').forEach((input) => {
  input.addEventListener('input', () => {
    if (input.value.trim()) setError(input, '');
  });
});

/* --------------------------------------------------------------------------
   Gallery lightbox
   -------------------------------------------------------------------------- */
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCaption = document.getElementById('lightbox-caption');
const lightboxClose = document.getElementById('lightbox-close');
let lastFocused = null;

function openLightbox(src, caption, alt) {
  if (!lightbox) return;
  lastFocused = document.activeElement;
  lightboxImg.src = src;
  lightboxImg.alt = alt || caption || 'PATH Fitness and Rehab';
  lightboxCaption.textContent = caption || '';
  lightbox.hidden = false;
  document.body.style.overflow = 'hidden';
  lightboxClose?.focus();
}

function closeLightbox() {
  if (!lightbox || lightbox.hidden) return;
  lightbox.hidden = true;
  lightboxImg.src = '';
  document.body.style.overflow = '';
  lastFocused?.focus?.();
}

document.querySelectorAll('[data-lightbox]').forEach((item) => {
  item.addEventListener('click', () => {
    const img = item.querySelector('img');
    openLightbox(item.dataset.lightbox, item.dataset.caption, img?.alt);
  });
});

lightboxClose?.addEventListener('click', closeLightbox);
lightbox?.addEventListener('click', (e) => {
  if (e.target === lightbox) closeLightbox();
});

/* --------------------------------------------------------------------------
   Footer year
   -------------------------------------------------------------------------- */
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());
