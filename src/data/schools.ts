/**
 * School data keyed by installation ID (from installations.ts).
 *
 * This file deliberately does NOT list on-post (DoDEA) schools. The hand-typed
 * lists it used to carry named schools that could not be confirmed to exist
 * and marked some real DoDEA installations as having none. Families can pick
 * housing from this screen, so it now sends them to the official finder.
 * Do not re-add school names without checking each one against dodea.edu.
 *
 * Sources:
 *  - DoDEA school finder: dodea.edu/schools
 *  - Military Interstate Children's Compact: mic3.net
 *  - School Liaison Program: dodea.edu/Partnership/schoolliaison
 */

export interface InstallationSchoolInfo {
  installationId: string;
  localDistrict?: string;       // CONUS: name of the local public school district
  districtUrl?: string;
  sloNotes?: string;            // SLO / school liaison notes
  notes?: string;
}

export const SCHOOL_DATA: InstallationSchoolInfo[] = [
  // ── ARMY — CONUS ───────────────────────────────────────────────────────────
  {
    installationId: 'fort_liberty',
    localDistrict: 'Cumberland County Schools (NC)',
    districtUrl: 'www.ccs.k12.nc.us',
    sloNotes: 'SLO office located on post. Cumberland County operates 10+ schools near the installation including district-run "military-friendly" schools.',
  },
  {
    installationId: 'fort_campbell',
    localDistrict: 'Clarksville-Montgomery County School System (TN) / Fort Campbell Independent School District (KY)',
  },
  {
    installationId: 'fort_cavazos',
    localDistrict: 'Killeen ISD / Copperas Cove ISD (TX)',
  },
  {
    installationId: 'fort_bliss',
    localDistrict: 'Ysleta ISD / El Paso ISD (TX)',
  },
  {
    installationId: 'fort_drum',
    localDistrict: 'Carthage Central School District / Indian River Central School District (NY)',
    notes: 'Fort Drum is relatively isolated. Contact the SLO early.',
  },
  {
    installationId: 'fort_moore',
    localDistrict: 'Muscogee County School District (GA)',
    districtUrl: 'www.muscogee.k12.ga.us',
    sloNotes: 'Muscogee County has a strong military family support program. SLO office at Fort Benning coordinates enrollment.',
  },
  {
    installationId: 'fort_stewart',
    localDistrict: 'Liberty County School System (GA)',
  },
  {
    installationId: 'fort_knox',
    localDistrict: 'Hardin County Schools (KY)',
  },
  {
    installationId: 'fort_sill',
    localDistrict: 'Lawton Public Schools (OK)',
  },
  {
    installationId: 'fort_novosel',
    localDistrict: 'Dale County Schools / Enterprise City Schools (AL)',
  },
  {
    installationId: 'fort_irwin',
    localDistrict: 'Silver Valley Unified School District (CA)',
    notes: 'NTC is highly isolated (Mojave Desert). Contact the SLO early.',
  },
  {
    installationId: 'schofield',
    localDistrict: 'Hawaii Department of Education — Central District (HI)',
    districtUrl: 'www.hawaiipublicschools.org',
    sloNotes: 'Hawaii has a single statewide school district. Wahiawa ES, Leilehua HS, and Wheeler MS are near post.',
  },
  {
    installationId: 'fort_wainwright',
    localDistrict: 'Fairbanks North Star Borough School District (AK)',
  },
  {
    installationId: 'fort_leonard_wood',
    localDistrict: 'Waynesville R-VI School District (MO)',
  },
  {
    installationId: 'fort_carson',
    localDistrict: 'Fountain-Fort Carson School District 8 / Harrison D-2 (CO)',
    districtUrl: 'www.ffc8.org',
    sloNotes: 'Fountain-Fort Carson D8 is a recognized military-friendly district with strong transition support.',
  },
  {
    installationId: 'jblm',
    localDistrict: 'Clover Park School District / North Thurston Public Schools (WA)',
    districtUrl: 'www.cloverpark.k12.wa.us',
  },

  // ── NAVY — CONUS ──────────────────────────────────────────────────────────
  {
    installationId: 'ns_norfolk',
    localDistrict: 'Norfolk City Public Schools / Virginia Beach City Public Schools (VA)',
    districtUrl: 'www.npsk12.com',
    sloNotes: 'Multiple districts serve the Hampton Roads area. Check with the Installation SLO for nearest school by BAH zip.',
  },
  {
    installationId: 'nas_pensacola',
    localDistrict: 'Escambia County School District (FL)',
    districtUrl: 'www.escambiaschools.org',
  },
  {
    installationId: 'nas_jacksonville',
    localDistrict: 'Duval County Public Schools (FL)',
    districtUrl: 'www.dcps.duvalschools.org',
  },
  {
    installationId: 'nas_san_diego',
    localDistrict: 'San Diego Unified School District (CA)',
    districtUrl: 'www.sandi.net',
  },
  {
    installationId: 'jbphh',
    localDistrict: 'Hawaii Department of Education — Honolulu District (HI)',
    districtUrl: 'www.hawaiipublicschools.org',
  },
  {
    installationId: 'subase_new_london',
    localDistrict: 'Groton Public Schools (CT)',
    districtUrl: 'www.groton.k12.ct.us',
  },

  // ── MARINES — CONUS ────────────────────────────────────────────────────────
  {
    installationId: 'camp_lejeune',
    localDistrict: 'Onslow County Schools (NC)',
    districtUrl: 'www.onslow.k12.nc.us',
  },
  {
    installationId: 'camp_pendleton',
    localDistrict: 'Fallbrook Union Elementary / Oceanside USD (CA)',
  },
  {
    installationId: 'quantico',
    localDistrict: 'Prince William County Public Schools (VA)',
  },
  {
    installationId: 'mcas_beaufort',
    localDistrict: 'Beaufort County School District (SC)',
    districtUrl: 'www.beaufort.k12.sc.us',
  },
  {
    installationId: 'mcas_cherry_point',
    localDistrict: 'Craven County Schools (NC)',
  },
  {
    installationId: 'mcb_hawaii',
    localDistrict: 'Hawaii Department of Education — Windward District (HI)',
    districtUrl: 'www.hawaiipublicschools.org',
    notes: 'Kailua ES, King Intermediate, and Kailua HS are the primary neighborhood schools.',
  },

  // ── AIR FORCE — CONUS ─────────────────────────────────────────────────────
  {
    installationId: 'jble',
    localDistrict: 'Hampton City Schools / Poquoson City Public Schools (VA)',
    districtUrl: 'www.hampton.k12.va.us',
  },
  {
    installationId: 'jba',
    localDistrict: 'Prince George\'s County Public Schools (MD)',
    districtUrl: 'www.pgcps.org',
  },
  {
    installationId: 'macdill',
    localDistrict: 'Hillsborough County Public Schools (FL)',
    districtUrl: 'www.sdhc.k12.fl.us',
  },
  {
    installationId: 'eglin',
    localDistrict: 'Okaloosa County School District (FL)',
  },
  {
    installationId: 'travis',
    localDistrict: 'Travis Unified School District (CA)',
    districtUrl: 'www.travisusd.org',
    notes: 'Travis USD is specifically formed to serve Travis AFB families — very military-aware.',
  },
  {
    installationId: 'nellis',
    localDistrict: 'Clark County School District (NV)',
    districtUrl: 'www.ccsd.net',
  },
  {
    installationId: 'hill',
    localDistrict: 'Davis School District / Ogden City School District (UT)',
  },
  {
    installationId: 'minot',
    localDistrict: 'Minot Public Schools (ND)',
    notes: 'Minot AFB is relatively isolated. Most families use Minot Public Schools.',
  },
  {
    installationId: 'keesler',
    localDistrict: 'Biloxi Public Schools (MS)',
    districtUrl: 'www.biloxischools.net',
  },
  {
    installationId: 'maxwell',
    localDistrict: 'Montgomery County Public Schools (AL)',
  },

  // ── ARMY — CONUS (additional) ──────────────────────────────────────────────
  {
    installationId: 'fort_sam_houston',
    localDistrict: 'North East ISD / San Antonio ISD (TX)',
    districtUrl: 'www.neisd.net',
    sloNotes: 'JBSA-Fort Sam Houston SLO coordinates with NEISD. MacArthur HS, Lee HS, and Johnson HS serve the area.',
  },
  {
    installationId: 'fort_eisenhower',
    localDistrict: 'Columbia County School System (GA)',
  },
  {
    installationId: 'fort_leavenworth',
    localDistrict: 'Leavenworth USD 453 (KS)',
  },
  {
    installationId: 'fort_johnson',
    localDistrict: 'Vernon Parish School Board (LA)',
    sloNotes: 'Leesville HS, Pickering HS, and South Beauregard HS serve the Fort Polk area. Contact SLO for school zone by address.',
  },
  {
    installationId: 'fort_richardson',
    localDistrict: 'Anchorage School District (AK)',
    districtUrl: 'www.asdk12.org',
    notes: 'JBER-Richardson families use Anchorage School District. Romig MS and East HS are closest to post housing.',
  },
  {
    installationId: 'fort_huachuca',
    localDistrict: 'Sierra Vista Unified School District (AZ)',
  },
  {
    installationId: 'fort_belvoir',
    localDistrict: 'Fairfax County Public Schools (VA)',
    districtUrl: 'www.fcps.edu',
    notes: 'FCPS is one of the largest and highest-performing districts in the country. Bryant Alternative HS and Lee HS are near post.',
  },
  {
    installationId: 'fort_myer',
    localDistrict: 'Arlington Public Schools (VA)',
    districtUrl: 'www.apsva.us',
  },
  {
    installationId: 'redstone_arsenal',
    localDistrict: 'Huntsville City Schools (AL)',
    districtUrl: 'www.huntsvillecityschools.org',
    notes: 'Huntsville City Schools has a strong STEM focus. Huntsville HS and Grissom HS serve families near Redstone.',
  },
  {
    installationId: 'aberdeen_pg',
    localDistrict: 'Harford County Public Schools (MD)',
    districtUrl: 'www.hcps.org',
  },
  {
    installationId: 'white_sands',
    localDistrict: 'Las Cruces Public Schools / Tularosa Municipal Schools (NM)',
    notes: 'Isolated installation. White Sands School (PK–8) on post is run by Las Cruces Public Schools, not DoDEA. High school students commute to Las Cruces or Tularosa.',
  },
  {
    installationId: 'usma',
    localDistrict: 'Highland Falls-Fort Montgomery Central School District (NY)',
    notes: 'Highland Falls-Fort Montgomery CSD serves West Point families. The district has a dedicated military family liaison.',
  },
  {
    installationId: 'carlisle_barracks',
    localDistrict: 'Carlisle Area School District (PA)',
    districtUrl: 'www.carlislepa.org',
  },
  {
    installationId: 'fort_hamilton',
    localDistrict: 'New York City DOE — District 20 (NY)',
    notes: 'Fort Hamilton is in Brooklyn. NYC DOE serves the area. Contact the SLO for school selection guidance in the NYC system.',
  },
  {
    installationId: 'fort_dix',
    localDistrict: 'New Hanover Township School District / Wrightstown Borough Schools (NJ)',
    notes: 'JB MDL families near Fort Dix area use local NJ districts. Contact SLO for school zone by housing address.',
  },
  {
    installationId: 'fort_detrick',
    localDistrict: 'Frederick County Public Schools (MD)',
    districtUrl: 'www.fcps.org',
  },
  {
    installationId: 'fort_riley',
    localDistrict: 'Geary County USD 475 (KS)',
    districtUrl: 'www.usd475.org',
    notes: 'USD 475 (not DoDEA) operates one middle school and four elementary schools directly on post — Fort Riley Elementary, Morris Hill Elementary, Seitz Elementary, Ware Elementary, and Fort Riley Middle School.',
  },
  {
    installationId: 'fort_gregg_adams',
    localDistrict: 'Prince George County Public Schools (VA)',
    notes: 'Prince George County Public Schools operates an elementary and a middle school directly on post. High school students attend Prince George HS off post.',
  },

  // ── NAVY — CONUS (additional) ──────────────────────────────────────────────
  {
    installationId: 'nbk',
    localDistrict: 'Central Kitsap School District / Bremerton School District (WA)',
    districtUrl: 'www.cksd.wednet.edu',
  },
  {
    installationId: 'nas_whidbey',
    localDistrict: 'Oak Harbor School District (WA)',
    districtUrl: 'www.ohsd.net',
    notes: 'Oak Harbor SD is a very military-friendly district — approximately 40% of students are from military families. Strong transition support.',
  },
  {
    installationId: 'nas_lemoore',
    localDistrict: 'Lemoore Union Elementary / Lemoore Union High School District (CA)',
  },
  {
    installationId: 'nas_north_island',
    localDistrict: 'Coronado Unified School District (CA)',
    districtUrl: 'www.coronadousd.net',
    notes: 'Coronado USD is a small, high-performing district. Coronado HS serves the island community.',
  },
  {
    installationId: 'ns_great_lakes',
    localDistrict: 'North Chicago Community Unit School District 187 (IL)',
    notes: 'Primarily a training command — many families live off base in Lake County. District 187 or Waukegan CUSD serve most families.',
  },
  {
    installationId: 'nas_oceana',
    localDistrict: 'Virginia Beach City Public Schools (VA)',
    districtUrl: 'www.vbschools.com',
    notes: 'VBCPS is a large military-friendly district. Princess Anne HS, Kempsville HS, and Kellam HS are near the base.',
  },
  {
    installationId: 'nas_patuxent',
    localDistrict: 'St. Mary\'s County Public Schools (MD)',
    districtUrl: 'www.smcps.org',
  },
  {
    installationId: 'ns_newport',
    localDistrict: 'Newport Public Schools (RI)',
    districtUrl: 'www.newportschools.org',
  },
  {
    installationId: 'nas_corpus_christi',
    localDistrict: 'Corpus Christi ISD (TX)',
    districtUrl: 'www.ccisd.us',
  },
  {
    installationId: 'subase_kings_bay',
    localDistrict: 'Camden County Schools (GA)',
    notes: 'St. Marys HS and Camden County HS serve the Kings Bay community.',
  },
  {
    installationId: 'nws_charleston',
    localDistrict: 'Berkeley County School District (SC)',
    districtUrl: 'www.bcsdschools.net',
  },
  {
    installationId: 'nas_fallon',
    localDistrict: 'Churchill County School District (NV)',
  },
  {
    installationId: 'nas_meridian',
    localDistrict: 'Lauderdale County School District (MS)',
    districtUrl: 'www.lauderdale.k12.ms.us',
    notes: 'No schools on base. Families are zoned into Northeast Lauderdale elementary, middle, and high school.',
  },

  // ── MARINES — CONUS (additional) ──────────────────────────────────────────
  {
    installationId: 'mcas_miramar',
    localDistrict: 'San Diego Unified School District (CA)',
    districtUrl: 'www.sandi.net',
    notes: 'Mira Mesa HS and Scripps Ranch HS are the primary high schools. Contact SLO for school zones.',
  },
  {
    installationId: 'mcas_new_river',
    localDistrict: 'Onslow County Schools (NC)',
    districtUrl: 'www.onslow.k12.nc.us',
    notes: 'Shares a district with Camp Lejeune. Dixon HS and Jacksonville HS serve the area.',
  },
  {
    installationId: 'mcas_yuma',
    localDistrict: 'Yuma Union High School District / Crane Elementary District (AZ)',
  },
  {
    installationId: 'mcagcc_29palms',
    localDistrict: 'Morongo Unified School District (CA)',
    districtUrl: 'www.morongo.k12.ca.us',
    sloNotes: 'MUSD is headquartered in Twentynine Palms and serves the base directly. Highly isolated area — contact the SLO early for enrollment and transition support.',
  },
  {
    installationId: 'mclb_albany',
    localDistrict: 'Dougherty County School System (GA)',
    notes: 'Worth County and Lee County School Systems also serve families depending on off-post address. No schools on base.',
  },
  {
    installationId: 'mclb_barstow',
    localDistrict: 'Barstow Unified School District (CA)',
    districtUrl: 'www.barstow.k12.ca.us',
    notes: 'Shares the Mojave Desert region with Fort Irwin, but is a separate, closer district. Bus transportation is available from base.',
  },
  {
    installationId: 'mcrd_parris_island',
    localDistrict: 'Beaufort County School District (SC)',
    notes: 'No schools on Parris Island itself. The School Liaison is run out of nearby MCAS Beaufort.',
  },
  {
    installationId: 'mcrd_san_diego',
    localDistrict: 'San Diego Unified School District (CA)',
    districtUrl: 'www.sandiegounified.org',
    notes: 'No family housing on the Depot itself; most families live off post around Point Loma and elsewhere in San Diego Unified.',
  },
  {
    installationId: 'mcmwtc_bridgeport',
    localDistrict: 'Eastern Sierra Unified School District (CA)',
    notes: 'Extremely isolated High Sierra posting. Most military families live in Coleville, NV and use Douglas County School District (NV) instead — verify current zoning with the SLO before PCSing.',
  },
  {
    installationId: 'marine_barracks_dc',
    localDistrict: 'DC Public Schools (DCPS)',
    districtUrl: 'osse.dc.gov',
    notes: 'No schools at 8th & I. Under a DCPS Chancellor directive, any K–12 child of an active-duty parent living on a DC military installation can enroll in DCPS regardless of home address. Contact the Family Readiness Officer for enrollment help.',
  },

  // ── AIR FORCE — CONUS (additional) ────────────────────────────────────────
  {
    installationId: 'wpafb',
    localDistrict: 'Fairborn City Schools / Beavercreek City Schools (OH)',
    districtUrl: 'www.fairborn.k12.oh.us',
    notes: 'Fairborn HS and Beavercreek HS are the primary schools. Both districts have strong STEM programs aligned with the base\'s aerospace mission.',
  },
  {
    installationId: 'tinker',
    localDistrict: 'Midwest City-Del City School District / Choctaw-Nicoma Park Schools (OK)',
    districtUrl: 'www.mid-del.net',
  },
  {
    installationId: 'barksdale',
    localDistrict: 'Bossier Parish Schools (LA)',
    districtUrl: 'www.bossierschools.org',
    notes: 'Airline HS and Bossier HS are the primary schools for Barksdale families.',
  },
  {
    installationId: 'fort_mcnair',
    localDistrict: 'DC Public Schools (DC)',
    districtUrl: 'dcps.dc.gov',
    notes: 'Small installation in Washington DC. DCPS serves the area; many families opt for DC charter schools.',
  },
  {
    installationId: 'mcconnell',
    localDistrict: 'Derby USD 260 (KS)',
    districtUrl: 'www.derbyschools.com',
    notes: 'Derby holds Kansas\' Purple Star Designation for military-family support. Wineteer Elementary is adjacent to base housing.',
  },
  {
    installationId: 'grand_forks',
    localDistrict: 'Grand Forks Public Schools (ND)',
    notes: 'Nathan Twining Elementary & Middle School sits directly on base — a public school (District #140) contracted through Grand Forks Public Schools, not DoDEA. High schoolers commute into Grand Forks.',
  },
  {
    installationId: 'fe_warren',
    localDistrict: 'Laramie County School District #1 (WY)',
    districtUrl: 'www.laramie1.org',
    notes: 'Largest school district in Wyoming. Several LCSD1 schools hold Purple Star recognition for military-family support.',
  },
  {
    installationId: 'buckley_sfb',
    localDistrict: 'Aurora Public Schools (CO)',
    districtUrl: 'www.aurorak12.org',
    notes: 'Families in Buckley\'s privatized housing are zoned to Murphy Creek (K–8) and Gateway HS, or Mosley P–8 and Vista Peak Preparatory depending on housing area.',
  },
  {
    installationId: 'cape_canaveral_sfs',
    localDistrict: 'Brevard County Public Schools (FL)',
    districtUrl: 'www.brevardschools.org',
    notes: 'No on-base schools or childcare. Shares Brevard Public Schools with nearby Patrick SFB; Satellite HS is a common zone.',
  },
];

// Build lookup map by installationId
const SCHOOL_MAP = new Map<string, InstallationSchoolInfo>(
  SCHOOL_DATA.map((s) => [s.installationId, s]),
);

export function getSchoolInfo(installationId: string): InstallationSchoolInfo | null {
  return SCHOOL_MAP.get(installationId) ?? null;
}

// ── PCS school checklist ──────────────────────────────────────────────────────

export const PCS_CHECKLIST = [
  {
    step: 1,
    title: 'Get Records Before You Leave',
    body: 'Request official academic records, immunization records, IEP/504 documents, and sports physicals from your current school. Ask for sealed originals and unofficial copies.',
    icon: '📋',
  },
  {
    step: 2,
    title: 'Contact the SLO Early',
    body: 'The School Liaison Officer (SLO) at your gaining installation can tell you exactly which schools serve each neighborhood, enrollment timelines, and any registration requirements. Contact them 60–90 days out.',
    icon: '📞',
  },
  {
    step: 3,
    title: 'Research the School District',
    body: 'Check if the gaining state is part of the Military Interstate Children\'s Compact (MIC3). Review the district website for course equivalency policies — some states require different credits for graduation.',
    icon: '🔍',
  },
  {
    step: 4,
    title: 'Ask About McKinney-Vento',
    body: 'If your family has no fixed home during the move (for example, a hotel with nowhere else to go), your child may qualify under McKinney-Vento to enroll right away, even without records. It is decided case by case, so ask the district\'s homeless education liaison. A PCS alone does not automatically qualify.',
    icon: '⚖️',
  },
  {
    step: 5,
    title: 'Enroll ASAP',
    body: 'Enroll as soon as housing is confirmed. For popular DoDEA schools, spaces may be limited. Bring: PCS orders, proof of residence, immunization records, and birth certificate.',
    icon: '🏫',
  },
  {
    step: 6,
    title: 'Flag IEP / 504 Needs',
    body: 'If your child has an IEP or 504 plan, notify the new school IN WRITING before the first day. The new school must provide comparable services right away while it reviews the plan.',
    icon: '📌',
  },
];

// ── Know-your-rights items ─────────────────────────────────────────────────────

export const RIGHTS_DATA = [
  {
    icon: '🤝',
    title: 'MIC3 Compact',
    body: 'The Military Interstate Children\'s Compact Commission covers 50 states + DC. It ensures credit transfers, course placement, and enrollment/eligibility rules work across state lines for military families. Check mic3.net.',
  },
  {
    icon: '🏠',
    title: 'McKinney-Vento Act',
    body: 'Protects children without a fixed, regular and adequate home. Temporary lodging during a PCS may or may not count; the district decides case by case. Children who qualify can enroll immediately and may get transportation.',
  },
  {
    icon: '📚',
    title: 'Credit Flexibility',
    body: 'Under MIC3, states must grant immediate course or educational program placement, waive local policies that differ from the sending state, and give military children the same opportunity to qualify for advanced programs.',
  },
  {
    icon: '🎓',
    title: 'Graduation Requirements',
    body: 'If your child has met graduation requirements in a previous state, MIC3 member states must waive course requirements the child has already met in similar coursework, or give a reasonable justification for refusing.',
  },
  {
    icon: '⚽',
    title: 'Sports & Activities',
    body: 'MIC3 states must help transferring military children join extracurricular activities even if tryout or sign-up dates were missed, as long as the child is otherwise qualified. It does not guarantee a spot on a team.',
  },
];
