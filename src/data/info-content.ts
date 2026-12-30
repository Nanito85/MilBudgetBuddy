// Short "what is this and how do I use it" text for the (i) button on each
// main screen. Keep each entry brief: one summary line plus a few steps.

export type InfoTopic = 'home' | 'budget' | 'spending' | 'goals' | 'kids' | 'tools';

export interface InfoContent {
  title: string;
  summary: string;
  steps: { heading: string; body: string }[];
  note?: string;
}

export const INFO_CONTENT: Record<InfoTopic, InfoContent> = {
  home: {
    title: 'Home',
    summary:
      'Your dashboard. It shows an estimate of your monthly pay, built from your profile, plus a snapshot of your budget, debt and net worth.',
    steps: [
      { heading: 'Set up your profile', body: 'Tap the personnel card (or "Set Up Profile") to enter your rank, years of service, duty station and family. Everything on this screen depends on it.' },
      { heading: 'Read your paycheck estimate', body: 'The paycheck estimate lists estimated entitlements, deductions and take-home pay. Tap a section to see how it was figured.' },
      { heading: 'Follow the cards below', body: 'Budget Ops, Debt Payoff and Net Worth show your progress at a glance. Tap any card to open it. Quick Access jumps to your most-used tools.' },
    ],
    note: 'All pay figures are estimates. Your actual LES is the final word.',
  },
  budget: {
    title: 'Budget: planning',
    summary:
      'Decide where your take-home pay goes each month. You give every category a monthly amount, and the app shows what is left to assign.',
    steps: [
      { heading: 'Start from your net pay', body: 'The bar at the top compares what you have budgeted to your estimated monthly take-home from Home.' },
      { heading: 'Set an amount per category', body: 'Tap a category and enter its monthly amount (rent, food, car, savings and so on). You can add your own categories too.' },
      { heading: 'Aim for zero left over', body: 'When Remaining reaches $0, every dollar has a job. If you budget more than your pay, a warning appears. Trim a category to fix it.' },
    ],
    note: 'These are your plans. Use the SPENDING tab to track what you actually spend.',
  },
  spending: {
    title: 'Budget: spending',
    summary:
      'Log what you actually spend and see how it compares to the plan you set on the BUDGET tab, category by category, for the current month.',
    steps: [
      { heading: 'Log an expense', body: 'Tap "+ Log" next to a category, enter the amount and an optional note, then Save. The bar and the totals update right away.' },
      { heading: 'Watch the bars', body: 'Green means on track, yellow means you have used over 80% of that category, and red means you are over budget.' },
      { heading: 'Fix mistakes', body: 'Tap any transaction in the list to change its amount, note, category or date, or to delete it.' },
    ],
    note: 'Only the current month is shown. Move an expense to an earlier date and it counts toward that month instead.',
  },
  goals: {
    title: 'Budget: savings goals',
    summary:
      'Set something you are saving toward, like an emergency fund, a car or a trip, and track your progress until you reach it.',
    steps: [
      { heading: 'Create a goal', body: 'Add a goal with a name and a target amount. Pick a category so it is easy to spot.' },
      { heading: 'Add money as you save', body: 'When you put money aside, record a deposit on that goal. The progress bar fills toward your target.' },
      { heading: 'Withdraw if needed', body: 'If you take money back out, record a withdrawal so your progress stays honest.' },
    ],
    note: 'Goals track your savings in the app. They do not move real money between accounts.',
  },
  kids: {
    title: 'Kids (Cadet HQ)',
    summary:
      'Teach your kids money skills. Each child gets their own profile with savings goals, chores and daily finance tips written for kids.',
    steps: [
      { heading: 'Enroll a cadet', body: 'Tap "+ Enroll New Cadet" and add your child\'s name. Tap their card to open it.' },
      { heading: 'Set goals and chores', body: 'A goal is something they want to buy, like a bike or a game. Chores have dollar values, and each finished chore moves the goal bar forward.' },
      { heading: 'Hand off to Kids Mode', body: 'Hand the phone to your child with Kids Mode on. A parent PIN is needed to get back to the normal app.' },
    ],
    note: 'Long-press a cadet card to remove it.',
  },
  tools: {
    title: 'Tools',
    summary:
      'A toolbox of military money calculators and guides: pay, housing, moving, deployment, taxes, investing and more.',
    steps: [
      { heading: 'Find a tool', body: 'Search by name at the top, or browse the groups and tap one to open its list.' },
      { heading: 'Start from your situation', body: 'Moving, deploying or getting out? Use the quick situation cards for the right tools in the right order.' },
      { heading: 'Use the numbers as estimates', body: 'Calculators use your profile where they can. Change any value to try "what if" scenarios. Nothing you try changes your saved profile.' },
    ],
    note: 'Results are estimates for planning. Check official sources before big decisions.',
  },
};
