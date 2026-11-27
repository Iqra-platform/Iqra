export const ONBOARDING_COPY = {
  steps: [
    { id: 'add-pdf', title: 'Add a PDF', body: 'Choose a book from your device.' },
    { id: 'notes', title: 'Notes', body: 'Find saved notes and highlights.' },
    { id: 'review', title: 'Review', body: 'Practice what you saved.' },
    { id: 'stats', title: 'Stats', body: 'Track your reading and set goals.' },
  ],
  skip: 'Skip tour',
  back: 'Back',
  next: 'Next',
  done: 'Done',
  showIntro: 'Show intro',
} as const;
