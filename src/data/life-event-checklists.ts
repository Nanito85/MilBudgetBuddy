export type LifeEventType =
  | 'pcs'
  | 'promotion'
  | 'deployment'
  | 'marriage'
  | 'new_child'
  | 'separation'
  | 'tdy'
  | 'bah_change';

export interface ChecklistTemplate {
  id: string;
  label: string;
  why?: string;    // one line: why it matters
  route?: string;  // matching tool in the app
  category: 'finance' | 'admin' | 'family' | 'housing' | 'benefits';
}

export interface LifeEventMeta {
  type: LifeEventType;
  icon: string;
  title: string;
  description: string;
  color: string;
  checklist: ChecklistTemplate[];
  // Points to a dedicated, more detailed standalone tool that covers the same
  // life event in depth (e.g. a full phased timeline vs. this quick task
  // list). Optional — most life events don't have one. Surfaced as a link in
  // life-events.tsx so browsing either tool leads to the other.
  relatedTool?: { label: string; route: string };
}

export const LIFE_EVENTS: Record<LifeEventType, LifeEventMeta> = {
  pcs: {
    type: 'pcs',
    icon: '📦',
    title: 'PCS Move',
    description: 'Permanent Change of Station — financial prep, housing, and admin tasks.',
    color: '#1565C0',
    checklist: [
      { id: 'pcs_orders',
        why: 'Housing, travel, and lease-break requests all ask for them.', label: 'Request a copy of PCS orders', category: 'admin' },
      { id: 'pcs_finance',
        why: 'Gets advances and allowances set up and avoids pay errors.', label: 'Notify finance office of upcoming PCS', category: 'finance' },
      { id: 'pcs_bah',
        why: 'Your housing budget depends on it.', route: '/pcs-calculator', label: 'Look up BAH rate at gaining station', category: 'finance' },
      { id: 'pcs_housing',
        why: 'Waitlists can be long.', label: 'Contact gaining installation housing office', category: 'housing' },
      { id: 'pcs_hhg',
        why: 'Peak summer dates fill early.', label: 'Schedule HHG transportation through TMO', category: 'housing' },
      { id: 'pcs_dity',
        why: 'Compare the estimate with your real moving costs.', route: '/dity-calculator', label: 'Calculate DITY/PPM move incentive if self-moving', category: 'finance' },
      { id: 'pcs_tle',
        why: 'Helps cover temporary lodging around the move.', route: '/tle-calculator', label: 'Apply for TLE/TLA if eligible', category: 'finance' },
      { id: 'pcs_unit',
        why: 'Find out your report date, sponsor, and check-in steps.', label: 'Contact gaining unit for in-processing info', category: 'admin' },
      { id: 'pcs_bank',
        why: 'Stops mail and card problems after the move.', label: 'Update address with bank and credit cards', category: 'finance' },
      { id: 'pcs_deers',
        why: 'Keeps TRICARE and ID records correct.', label: 'Update DEERS record at gaining installation', category: 'admin' },
      { id: 'pcs_insurance',
        why: 'Rates and required coverage differ by state.', label: 'Update car insurance for new state', category: 'finance' },
      { id: 'pcs_vehicle',
        why: 'Military members can often keep home-state registration. Check the rules.', label: 'Update vehicle registration for new state', category: 'admin' },
      { id: 'pcs_utilities',
        why: 'Avoids paying for a home you left.', label: 'Cancel or transfer utilities at current home', category: 'housing' },
      { id: 'pcs_schools',
        why: 'Enrollment rules and dates vary by district.', route: '/schools-finder', label: 'Research schools / DoDEA options for dependents', category: 'family' },
      { id: 'pcs_will',
        why: 'State rules differ; JAG can review for free.', label: 'Review will and beneficiaries before move', category: 'admin' },
    ],
  },
  promotion: {
    type: 'promotion',
    icon: '⭐',
    title: 'Promotion',
    description: 'Verify pay increase, update benefits, and review coverage.',
    color: '#F0A500',
    checklist: [
      { id: 'promo_les',
        why: 'Catch pay errors early.', route: '/les-decoder', label: 'Verify pay increase on next LES', category: 'finance' },
      { id: 'promo_bah',
        why: 'BAH is set by grade, so it usually rises.', route: '/bah-guide', label: 'Check if BAH rate changes with new grade', category: 'finance' },
      { id: 'promo_tsp',
        why: 'Saving part of a raise is the easiest time to save more.', route: '/tsp-calculator', label: 'Review TSP contribution percentage with new pay', category: 'finance' },
      { id: 'promo_sgli',
        why: 'Your family needs may have changed.', label: 'Review SGLI coverage amount', category: 'benefits' },
      { id: 'promo_will',
        why: 'Keep names and rank current.', label: 'Update will / legal documents', category: 'admin' },
      { id: 'promo_budget',
        why: 'Plan the raise before you spend it.', route: '/savings-rate', label: 'Update budget with new take-home pay', category: 'finance' },
    ],
  },
  deployment: {
    type: 'deployment',
    icon: '🪖',
    title: 'Deployment',
    description: 'Financial prep, family protections, and benefits activation.',
    color: '#B22234',
    checklist: [
      { id: 'dep_allotment',
        why: 'Makes sure bills are covered while you are away.', label: 'Set up pay allotment for family if needed', category: 'finance' },
      { id: 'dep_poa',
        why: 'Lets someone sign or manage money for you.', label: 'Establish Power of Attorney for spouse / family', category: 'admin' },
      { id: 'dep_sgli',
        why: 'The beneficiary form decides who is paid.', label: 'Verify SGLI beneficiaries are up to date', category: 'benefits' },
      { id: 'dep_sdp',
        why: 'Guaranteed 10% a year while you are eligible.', route: '/deployment-savings', label: 'Enroll in Savings Deposit Program (10% APR, up to $10k)', category: 'finance' },
      { id: 'dep_scra',
        why: 'It is not automatic: the lender needs your written notice and orders.', route: '/scra-guide', label: 'Debts from before active duty? Ask lenders in writing for the SCRA 6% cap', category: 'finance' },
      { id: 'dep_bank',
        why: 'Overseas card use can be blocked.', label: 'Notify bank of deployment to prevent fraud holds', category: 'finance' },
      { id: 'dep_autopay',
        why: 'A missed bill still hurts your credit while deployed.', label: 'Set up auto-pay for all recurring bills', category: 'finance' },
      { id: 'dep_czte',
        why: 'Check your LES for the tax exclusion.', route: '/deployment-calculator', label: 'Verify Combat Zone Tax Exclusion is activated', category: 'finance' },
      { id: 'dep_redcross',
        why: 'Red Cross messages are how families reach you in an emergency.', label: 'Update Red Cross emergency contact information', category: 'admin' },
      { id: 'dep_dental',
        why: 'Fix problems before you are far from care.', label: 'Get dental and medical checked before departure', category: 'benefits' },
      { id: 'dep_budget',
        why: 'Pay changes during deployment and again when you return.', route: '/deployment-savings', label: 'Create deployment budget plan for family', category: 'finance' },
    ],
  },
  marriage: {
    type: 'marriage',
    icon: '💍',
    title: 'Marriage',
    description: 'Enroll your spouse, update benefits, and adjust your pay.',
    color: '#6A1B9A',
    checklist: [
      { id: 'mar_deers',
        why: 'Required before spouse benefits start.', label: 'Register marriage and enroll spouse in DEERS', category: 'admin' },
      { id: 'mar_tricare',
        why: 'Choose a plan so care is covered.', route: '/tricare-estimator', label: 'Enroll spouse in TRICARE', category: 'benefits' },
      { id: 'mar_bah',
        why: 'The higher rate is not paid until finance has your documents.', route: '/bah-guide', label: 'Update BAH to "with dependent" rate', category: 'finance' },
      { id: 'mar_sgli',
        why: 'Marriage does not change your beneficiary form by itself.', label: 'Update SGLI beneficiary to spouse', category: 'benefits' },
      { id: 'mar_fsgli',
        why: 'Avoids surprise premiums or missing coverage.', label: 'Review spouse life insurance (FSGLI): premiums usually start automatically unless you reduce or decline (not automatic for dual-military)', category: 'benefits' },
      { id: 'mar_tsp',
        why: 'Your beneficiary form controls who gets your TSP.', route: '/tsp-calculator', label: 'Update TSP beneficiary designation', category: 'finance' },
      { id: 'mar_bank',
        why: 'Decide together how shared bills get paid.', label: 'Add spouse to bank accounts if desired', category: 'finance' },
      { id: 'mar_will',
        why: 'Marriage can change who inherits.', label: 'Create or update will and POA', category: 'admin' },
      { id: 'mar_id',
        why: 'Needed for base access and care.', label: 'Get dependent military ID card for spouse', category: 'admin' },
      { id: 'mar_budget',
        why: 'One plan for both incomes and debts.', route: '/savings-rate', label: 'Create combined household budget', category: 'finance' },
    ],
  },
  new_child: {
    type: 'new_child',
    icon: '👶',
    title: 'New Child',
    description: 'Register your child, update benefits, and plan for new expenses.',
    color: '#00897B',
    checklist: [
      { id: 'child_deers',
        why: 'Claims can be denied if registration is late.', label: 'Register child in DEERS within 90 days of birth (120 overseas) to keep TRICARE coverage', category: 'admin' },
      { id: 'child_tricare',
        why: 'Confirm the plan you want for your child.', route: '/tricare-estimator', label: 'Enroll child in TRICARE', category: 'benefits' },
      { id: 'child_bah',
        why: 'BAH changes only if you had no dependents before.', route: '/bah-guide', label: 'Update BAH dependency status if first child', category: 'finance' },
      { id: 'child_sgli',
        why: 'Keep beneficiary choices current.', label: 'Update SGLI beneficiaries', category: 'benefits' },
      { id: 'child_id',
        why: 'A DEERS record is still required at any age.', label: 'Dependent ID card: usually not needed until age 10', category: 'admin' },
      { id: 'child_savings',
        why: 'Starting early gives the money more time to grow.', label: 'Open college savings (529 or Coverdell ESA)', category: 'finance' },
      { id: 'child_cyss',
        why: 'Waitlists are often months long.', label: 'Check childcare availability on base (CYSS)', category: 'family' },
      { id: 'child_budget',
        why: 'Childcare is usually the biggest new cost.', route: '/savings-rate', label: 'Update budget for new child expenses', category: 'finance' },
    ],
  },
  separation: {
    type: 'separation',
    icon: '🎗️',
    title: 'Separation / Retirement',
    description: 'Transition planning, VA benefits, and financial continuity.',
    color: '#37474F',
    relatedTool: { label: 'Open the full 12-month Separation Checklist', route: '/ets-checklist' },
    checklist: [
      { id: 'sep_tap',
        why: 'Required, and it covers benefits you must apply for.', label: 'Attend TAP (Transition Assistance Program)', category: 'admin' },
      { id: 'sep_va_disability',
        why: 'Filing before or within 1 year protects your start date.', route: '/va-disability', label: 'File for VA disability rating before separation', category: 'benefits' },
      { id: 'sep_vgli',
        why: 'No health questions inside that window.', label: 'Convert SGLI to VGLI within 240 days of separation to skip health questions', category: 'benefits' },
      { id: 'sep_va_health',
        why: 'Separate from a disability claim.', label: 'Enroll in VA healthcare', category: 'benefits' },
      { id: 'sep_sbp',
        why: 'Retirees only. The choice is usually permanent.', route: '/sbp-calculator', label: 'Evaluate Survivor Benefit Plan (SBP) options', category: 'finance' },
      { id: 'sep_tricare',
        why: 'Active-duty coverage ends; do not leave a gap.', route: '/tricare-estimator', label: 'Health coverage: TAMP if eligible, then CHCBP within 60 days; retirees review TRICARE Retiree / Retired Reserve', category: 'benefits' },
      { id: 'sep_gi_bill',
        why: 'Apply early; approval takes weeks.', route: '/gi-bill-calculator', label: 'File for GI Bill education benefits', category: 'benefits' },
      { id: 'sep_tsp',
        why: 'Cashing out early can cost tax plus a penalty.', route: '/tsp-calculator', label: 'Plan TSP withdrawal / rollover strategy', category: 'finance' },
      { id: 'sep_les',
        why: 'You need them for taxes and pay disputes.', label: 'Request final LES and W-2 tax documents', category: 'finance' },
      { id: 'sep_budget',
        why: 'Tax-free allowances stop when you get out.', route: '/savings-rate', label: 'Create post-separation budget plan', category: 'finance' },
      { id: 'sep_resume',
        why: 'Civilian employers may not know military terms.', label: 'Update resume with military experience translated', category: 'admin' },
    ],
  },
  tdy: {
    type: 'tdy',
    icon: '✈️',
    title: 'TDY Assignment',
    description: 'Travel orders, per diem, and reimbursement tracking.',
    color: '#0277BD',
    checklist: [
      { id: 'tdy_orders',
        why: 'Without orders, costs may not be paid back.', label: 'Get TDY orders approved in writing', category: 'admin' },
      { id: 'tdy_perdiem',
        why: 'Sets your lodging limit and meal money.', route: '/tdy-optimizer', label: 'Look up per diem rates for destination', category: 'finance' },
      { id: 'tdy_lodging',
        why: 'Anything over the limit can come out of your pocket.', label: 'Book lodging at or under per diem rate', category: 'finance' },
      { id: 'tdy_gtc',
        why: 'Official travel costs go on this card.', label: 'Ensure Government Travel Card (GTC) is active', category: 'finance' },
      { id: 'tdy_receipts',
        why: 'Your voucher needs proof.', label: 'Keep all receipts (lodging, rental car, incidentals)', category: 'finance' },
      { id: 'tdy_voucher',
        why: 'Late vouchers delay your money and card payment.', label: 'Submit travel voucher within 5 days of return', category: 'finance' },
    ],
  },
  bah_change: {
    type: 'bah_change',
    icon: '🏠',
    title: 'BAH Change',
    description: 'Rate change due to promotion, dependency change, or MHA update.',
    color: '#2E7D32',
    checklist: [
      { id: 'bah_les',
        why: 'Errors can become a debt later.', route: '/les-decoder', label: 'Verify new BAH rate on next LES', category: 'finance' },
      { id: 'bah_budget',
        why: 'Adjust before the new amount arrives.', route: '/savings-rate', label: 'Update housing budget with new BAH rate', category: 'finance' },
      { id: 'bah_housing',
        why: 'Keep rent and utilities within the rate if you can.', route: '/bah-guide', label: 'Review housing costs vs new BAH rate', category: 'housing' },
      { id: 'bah_finance',
        why: 'Bring orders and dependency documents.', label: 'Contact finance office if BAH seems incorrect', category: 'finance' },
    ],
  },
};

export const ALL_LIFE_EVENT_TYPES = Object.keys(LIFE_EVENTS) as LifeEventType[];
