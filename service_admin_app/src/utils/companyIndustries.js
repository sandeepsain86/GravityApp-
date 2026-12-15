export const DEFAULT_COMPANY_INDUSTRIES = [
  'Agriculture & Allied Activities',
  'Agri-tech & Farm Equipment',
  'Animal Husbandry & Dairy',
  'Aquaculture & Fisheries',
  'Architecture & Urban Planning',
  'Automotive & Auto Components',
  'Aviation & Airlines',
  'Banking & Financial Services',
  'Beauty, Wellness & Personal Care',
  'Biotechnology & Life Sciences',
  'Building Materials & Cement',
  'Chemicals & Petrochemicals',
  'Cleaning & Facility Management',
  'Cloud Computing & Data Centres',
  'Commercial & Business Services',
  'Construction',
  'Construction & Infrastructure',
  'Consulting & Professional Services',
  'Consumer Electronics',
  'Consumer Goods & FMCG',
  'Defence & Aerospace',
  'E-commerce & Digital Marketplaces',
  'Education & EdTech',
  'Electrical Equipment & Appliances',
  'Electronics & Semiconductors',
  'Energy & Power',
  'Energy & Utilities',
  'Engineering & Industrial Machinery',
  'Environmental Services & Waste Management',
  'Events & Exhibitions',
  'Fashion & Apparel',
  'Film, Television & Digital Media',
  'Financial Technology (FinTech)',
  'Facilities Management',
  'Food & Beverage',
  'Food Processing & Packaging',
  'Forestry & Wood Products',
  'Gaming, Animation & VFX',
  'Gems, Jewellery & Precious Metals',
  'Government & Public Administration',
  'Healthcare',
  'Healthcare & Hospitals',
  'Hospitality',
  'Hospitality & Tourism',
  'Human Resources & Recruitment',
  'Information Technology & Software',
  'Insurance & Insurtech',
  'Internet & E-commerce',
  'Legal & Compliance Services',
  'Logistics & Warehousing',
  'Manufacturing',
  'Media, Advertising & Entertainment',
  'Medical Devices & Diagnostics',
  'Metals, Mining & Minerals',
  'Microfinance & NBFC',
  'Oil, Gas & Petroleum',
  'Other',
  'Pharmaceuticals',
  'Plastics, Polymers & Rubber',
  'Printing & Publishing',
  'Railways & Metro Transport',
  'Real Estate & Property Management',
  'Renewable Energy & Clean Technology',
  'Research & Development',
  'Retail',
  'Retail & Wholesale Trade',
  'Robotics & Industrial Automation',
  'Safety & Security Services',
  'Shipbuilding, Ports & Maritime',
  'Social Services & Non-profit',
  'Sports & Recreation',
  'Telecommunications',
  'Textile Manufacturing',
  'Textiles & Weaving',
  'Trading & Distribution',
  'Transportation & Mobility',
  'Utilities (Water, Electricity & Gas)',
  'Waste Management & Recycling',
  'Water & Sanitation Services',
];

export function companyIndustryOptions(catalogItems) {
  const labels = new Map();
  [...DEFAULT_COMPANY_INDUSTRIES, ...(Array.isArray(catalogItems)
    ? catalogItems.map((item) => item && item.label)
    : [])]
    .forEach((value) => {
      if (typeof value !== 'string' || !value.trim()) return;
      const label = value.trim();
      const key = label.toLowerCase();
      if (!labels.has(key)) labels.set(key, label);
    });

  return [...labels.values()]
    .sort((first, second) => {
      if (first === 'Other') return 1;
      if (second === 'Other') return -1;
      return first.localeCompare(second);
    })
    .map((label) => ({ value: label, label }));
}
