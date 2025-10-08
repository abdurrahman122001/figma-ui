import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { SearchableSelect } from './SearchableSelect';
import { Tooltip as TooltipComponent, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip, Cell, LabelList } from 'recharts';
import { Download, Loader2, AlertCircle } from 'lucide-react';

interface ResistanceData {
  organism: string;
  antibiotic: string;
  rate: number;
  resistant: number;
  total: number;
  formula: string;
}

interface AMRData {
  success: boolean;
  data: {
    nodeId: string;
    nodeName: string;
    totalRows: number;
    columns: string[];
    rows: Array<{
      "ROW IDX": number;
      ORGANISM: string;
      "AMP ND10"?: string | number;
      "CTX ND30"?: string | number;
      "CIP ND5"?: string | number;
      "GEN ND10"?: string | number;
      "CAZ ND30"?: string | number;
      "IPM ND10"?: string | number;
      "MEM ND10"?: string | number;
      "VAN ND30"?: string | number;
      "ERY ND15"?: string | number;
      "TCY ND30"?: string | number;
      "OXA ND1"?: string | number;
      "SXT ND1 2"?: string | number;
      "AMC ND20"?: string | number;
      "FOX ND30"?: string | number;
      [key: string]: any;
    }>;
  };
}

interface Filter {
  type: string;
  value: string;
  label: string;
}

interface FilterValueOption {
  value: string;
  label: string;
}

// Priority pathogen-antibiotic combinations resistance data
const resistanceData: ResistanceData[] = [
  { organism: 'Acinetobacter baumannii', antibiotic: 'Carbapenems', rate: 0, resistant: 0, total: 0, formula: 'A_BAUMANNII_CARBAPENEMS' },
  { organism: 'Escherichia coli', antibiotic: '3G Cephalosporins', rate: 0, resistant: 0, total: 0, formula: 'E_COLI_3G_CEPHALOSPORINS' },
  { organism: 'Escherichia coli', antibiotic: 'Carbapenems', rate: 0, resistant: 0, total: 0, formula: 'E_COLI_CARBAPENEMS' },
  { organism: 'Enterococci', antibiotic: 'Vancomycin', rate: 0, resistant: 0, total: 0, formula: 'ENTEROCOCCI_VANCOMYCIN' },
  { organism: 'Klebsiella pneumoniae', antibiotic: '3G Cephalosporins', rate: 0, resistant: 0, total: 0, formula: 'K_PNEUMONIAE_3G_CEPHALOSPORINS' },
  { organism: 'Klebsiella pneumoniae', antibiotic: 'Aminoglycosides', rate: 0, resistant: 0, total: 0, formula: 'K_PNEUMONIAE_AMINOGLYCOSIDES' },
  { organism: 'Klebsiella pneumoniae', antibiotic: 'Carbapenems', rate: 0, resistant: 0, total: 0, formula: 'K_PNEUMONIAE_CARBAPENEMS' },
  { organism: 'Klebsiella pneumoniae', antibiotic: 'Fluoroquinolones', rate: 0, resistant: 0, total: 0, formula: 'K_PNEUMONIAE_FLUOROQUINOLONES' },
  { organism: 'Pseudomonas aeruginosa', antibiotic: 'Carbapenems', rate: 0, resistant: 0, total: 0, formula: 'P_AERUGINOSA_CARBAPENEMS' },
  { organism: 'Staphylococcus aureus', antibiotic: 'Methicillin', rate: 0, resistant: 0, total: 0, formula: 'S_AUREUS_METHICILLIN' },
  { organism: 'Streptococcus pneumoniae', antibiotic: '3G Cephalosporins', rate: 0, resistant: 0, total: 0, formula: 'S_PNEUMONIAE_3G_CEPHALOSPORINS' },
  { organism: 'Streptococcus pneumoniae', antibiotic: 'Penicillin', rate: 0, resistant: 0, total: 0, formula: 'S_PNEUMONIAE_PENICILLIN' }
];

// Standardized filter options
const filterTypeOptions = [
  { value: 'SEX', label: 'Sex' },
  { value: 'AGE_CAT', label: 'Age Category' },
  { value: 'PATIENT_TYPE', label: 'Patient Type' },
  { value: 'WARD', label: 'Ward' },
  { value: 'INSTITUTION', label: 'Institution' },
  { value: 'DEPARTMENT', label: 'Department' },
  { value: 'WARD_TYPE', label: 'Ward Type' },
  { value: 'SPECIMEN_TYPE', label: 'Specimen Type' }
];

// Get resistance alert color based on percentage
const getResistanceAlertColor = (percentage: number): string => {
  if (percentage < 20) return '#16a34a'; // Green
  if (percentage < 40) return '#eab308'; // Yellow
  return '#dc2626'; // Red
};

// Format organism name according to scientific convention
const formatOrganismName = (organism: string): string => {
  const abbreviations: { [key: string]: string } = {
    'Acinetobacter baumannii': 'A. baumannii',
    'Escherichia coli': 'E. coli',
    'Enterococci': 'Enterococci',
    'Klebsiella pneumoniae': 'K. pneumoniae',
    'Pseudomonas aeruginosa': 'P. aeruginosa',
    'Staphylococcus aureus': 'S. aureus',
    'Streptococcus pneumoniae': 'S. pneumoniae'
  };
  return abbreviations[organism] || organism;
};

// Check if an isolate is resistant based on disk diffusion zone diameter
const isResistant = (zoneDiameter: string | number | undefined, antibiotic: string): boolean => {
  if (zoneDiameter === undefined || zoneDiameter === '' || zoneDiameter === null) return false;
  
  const numericValue = typeof zoneDiameter === 'string' ? parseInt(zoneDiameter) : zoneDiameter;
  if (isNaN(numericValue)) return false;

  // Resistance breakpoints based on CLSI guidelines (simplified)
  const resistanceBreakpoints: { [key: string]: number } = {
    'AMP ND10': 13,  // Ampicillin
    'CTX ND30': 22,  // Cefotaxime
    'CIP ND5': 15,   // Ciprofloxacin
    'GEN ND10': 12,  // Gentamicin
    'CAZ ND30': 17,  // Ceftazidime
    'IPM ND10': 19,  // Imipenem
    'MEM ND10': 19,  // Meropenem
    'VAN ND30': 14,  // Vancomycin (for Staphylococcus)
    'ERY ND15': 13,  // Erythromycin
    'TCY ND30': 14,  // Tetracycline
    'OXA ND1': 10,   // Oxacillin (MRSA detection)
    'SXT ND1 2': 10, // Trimethoprim/Sulfamethoxazole
    'AMC ND20': 13,  // Amoxicillin/Clavulanate
    'FOX ND30': 14,  // Cefoxitin
  };

  const breakpoint = resistanceBreakpoints[antibiotic];
  return breakpoint ? numericValue <= breakpoint : numericValue <= 15; // Default breakpoint
};

// Calculate resistance for specific organism-antibiotic combinations
const calculateResistance = (rows: any[], organismCode: string, antibioticCodes: string[], organismName: string, antibioticName: string) => {
  const relevantRows = rows.filter(row => row.ORGANISM === organismCode);
  
  let totalTested = 0;
  let resistantCount = 0;

  relevantRows.forEach(row => {
    let testedForThisCombination = false;
    let resistantToAny = false;

    antibioticCodes.forEach(antibioticCode => {
      if (row[antibioticCode] !== undefined && row[antibioticCode] !== '' && row[antibioticCode] !== null) {
        testedForThisCombination = true;
        if (isResistant(row[antibioticCode], antibioticCode)) {
          resistantToAny = true;
        }
      }
    });

    if (testedForThisCombination) {
      totalTested++;
      if (resistantToAny) {
        resistantCount++;
      }
    }
  });

  const resistanceRate = totalTested > 0 ? (resistantCount / totalTested) * 100 : 0;

  return {
    organism: organismName,
    antibiotic: antibioticName,
    rate: parseFloat(resistanceRate.toFixed(1)),
    resistant: resistantCount,
    total: totalTested,
    formula: `${organismName.toUpperCase().replace(/ /g, '_')}_${antibioticName.toUpperCase().replace(/ /g, '_')}`
  };
};

export function AMR_Human_Overview_PriorityBars() {
  const [activeFilters, setActiveFilters] = useState<Filter[]>([]);
  const [filterType, setFilterType] = useState<string>("");
  const [filterValue, setFilterValue] = useState<string>("");
  const [realResistanceData, setRealResistanceData] = useState<ResistanceData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dynamic filter value management
  const [filterValueCache, setFilterValueCache] = useState<Record<string, FilterValueOption[]>>({});
  const [loadingFilterValues, setLoadingFilterValues] = useState<Record<string, boolean>>({});
  const [filterValueErrors, setFilterValueErrors] = useState<Record<string, string>>({});

  // Fetch AMR data and calculate resistance rates
  const fetchResistanceData = async () => {
    try {
      setIsLoading(true);
      setError(null);
      
      console.log('Fetching AMR data for resistance calculations...');
      
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview');
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data: AMRData = await response.json();
      console.log('AMR data received for resistance calculations:', data);
      
      if (!data.success || !data.data || !data.data.rows) {
        throw new Error('Invalid data format from API');
      }

      let filteredRows = data.data.rows;

      // Apply active filters
      if (activeFilters.length > 0) {
        filteredRows = filteredRows.filter(row => {
          return activeFilters.every(filter => {
            const rowValue = row[filter.type];
            return rowValue?.toString() === filter.value;
          });
        });
      }

      console.log(`Processing ${filteredRows.length} rows after filtering`);

      // Calculate resistance rates for all priority combinations
      const calculatedData: ResistanceData[] = [
        // A. baumannii - Carbapenems
        calculateResistance(filteredRows, 'ac-', ['IPM ND10', 'MEM ND10'], 'Acinetobacter baumannii', 'Carbapenems'),
        
        // E. coli - 3G Cephalosporins
        calculateResistance(filteredRows, 'eco', ['CTX ND30', 'CAZ ND30', 'CRO ND30'], 'Escherichia coli', '3G Cephalosporins'),
        
        // E. coli - Carbapenems
        calculateResistance(filteredRows, 'eco', ['IPM ND10', 'MEM ND10'], 'Escherichia coli', 'Carbapenems'),
        
        // Enterococci - Vancomycin
        calculateResistance(filteredRows, 'efa', ['VAN ND30'], 'Enterococci', 'Vancomycin'),
        calculateResistance(filteredRows, 'efm', ['VAN ND30'], 'Enterococci', 'Vancomycin'),
        
        // K. pneumoniae - 3G Cephalosporins
        calculateResistance(filteredRows, 'kpn', ['CTX ND30', 'CAZ ND30', 'CRO ND30'], 'Klebsiella pneumoniae', '3G Cephalosporins'),
        
        // K. pneumoniae - Aminoglycosides
        calculateResistance(filteredRows, 'kpn', ['GEN ND10', 'AMK ND30', 'TOB ND10'], 'Klebsiella pneumoniae', 'Aminoglycosides'),
        
        // K. pneumoniae - Carbapenems
        calculateResistance(filteredRows, 'kpn', ['IPM ND10', 'MEM ND10'], 'Klebsiella pneumoniae', 'Carbapenems'),
        
        // K. pneumoniae - Fluoroquinolones
        calculateResistance(filteredRows, 'kpn', ['CIP ND5', 'NOR ND10', 'OFX ND5'], 'Klebsiella pneumoniae', 'Fluoroquinolones'),
        
        // P. aeruginosa - Carbapenems
        calculateResistance(filteredRows, 'pae', ['IPM ND10', 'MEM ND10'], 'Pseudomonas aeruginosa', 'Carbapenems'),
        
        // S. aureus - Methicillin
        calculateResistance(filteredRows, 'sau', ['OXA ND1', 'FOX ND30'], 'Staphylococcus aureus', 'Methicillin'),
        
        // S. pneumoniae - 3G Cephalosporins
        calculateResistance(filteredRows, 'spp', ['CTX ND30', 'CRO ND30'], 'Streptococcus pneumoniae', '3G Cephalosporins'),
        
        // S. pneumoniae - Penicillin
        calculateResistance(filteredRows, 'spp', ['PEN ND10'], 'Streptococcus pneumoniae', 'Penicillin')
      ];

      // Filter out combinations with no data
      const validData = calculatedData.filter(item => item.total > 0);
      
      console.log('Calculated resistance data:', validData);
      setRealResistanceData(validData);
      
    } catch (err) {
      console.error('Error fetching resistance data:', err);
      setError(err instanceof Error ? err.message : 'Failed to load resistance data');
      
      // Fallback to static data if API fails
      setRealResistanceData([
        { organism: 'Escherichia coli', antibiotic: '3G Cephalosporins', rate: 45.2, resistant: 142, total: 314, formula: 'E_COLI_3G_CEPHALOSPORINS' },
        { organism: 'Staphylococcus aureus', antibiotic: 'Methicillin', rate: 38.7, resistant: 89, total: 230, formula: 'S_AUREUS_METHICILLIN' },
        { organism: 'Klebsiella pneumoniae', antibiotic: '3G Cephalosporins', rate: 52.1, resistant: 112, total: 215, formula: 'K_PNEUMONIAE_3G_CEPHALOSPORINS' },
        { organism: 'Escherichia coli', antibiotic: 'Carbapenems', rate: 8.3, resistant: 12, total: 145, formula: 'E_COLI_CARBAPENEMS' },
        { organism: 'Pseudomonas aeruginosa', antibiotic: 'Carbapenems', rate: 28.9, resistant: 45, total: 156, formula: 'P_AERUGINOSA_CARBAPENEMS' }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch data when filters change
  useEffect(() => {
    fetchResistanceData();
  }, [activeFilters]);

  // Mock function for filter values (in real implementation, this would fetch from API)
  const getFilterValueOptions = (type: string): FilterValueOption[] => {
    if (!type) return [];
    
    // Mock data - in real implementation, this would come from your API
    const mockValues: Record<string, FilterValueOption[]> = {
      'SEX': [
        { value: 'm', label: 'Male' },
        { value: 'f', label: 'Female' }
      ],
      'PATIENT_TYPE': [
        { value: 'adu', label: 'Adult' },
        { value: 'ped', label: 'Pediatric' },
        { value: 'new', label: 'Newborn' }
      ],
      'WARD_TYPE': [
        { value: 'in', label: 'Inpatient' },
        { value: 'out', label: 'Outpatient' },
        { value: 'eme', label: 'Emergency' },
        { value: 'icu', label: 'ICU' }
      ],
      'SPECIMEN_TYPE': [
        { value: 'ur', label: 'Urine' },
        { value: 'bl', label: 'Blood' },
        { value: 'wd', label: 'Wound' },
        { value: 'st', label: 'Stool' }
      ]
    };

    return mockValues[type] || [];
  };

  // Filter helper functions
  const filterHelpers = {
    addFilter: () => {
      if (filterType && filterValue) {
        const typeOption = filterTypeOptions.find(opt => opt.value === filterType);
        const valueOption = getFilterValueOptions(filterType).find(opt => opt.value === filterValue);
        
        if (typeOption && valueOption) {
          const newFilter: Filter = {
            type: filterType,
            value: filterValue,
            label: `${typeOption.label}: ${valueOption.label}`
          };
          
          // Avoid duplicate filters
          const isDuplicate = activeFilters.some(
            filter => filter.type === newFilter.type && filter.value === newFilter.value
          );
          
          if (!isDuplicate) {
            setActiveFilters([...activeFilters, newFilter]);
          }
        }
        
        // Reset form
        setFilterType('');
        setFilterValue('');
      }
    },
    
    removeFilter: (index: number) => {
      setActiveFilters(activeFilters.filter((_, i) => i !== index));
    },
    
    clearAllFilters: () => {
      setActiveFilters([]);
    }
  };

  // Get resistance profile data for chart
  const getResistanceProfileData = () => {
    const currentData = realResistanceData.length > 0 ? realResistanceData : resistanceData;
    
    const chartData = currentData.map(item => ({
      organism: item.organism,
      antibiotic: item.antibiotic,
      rate: item.rate,
      resistant: item.resistant,
      total: item.total,
      displayName: `${formatOrganismName(item.organism)} vs ${item.antibiotic}`,
      color: getResistanceAlertColor(item.rate)
    }));
    
    // Sort by resistance rate in descending order (highest resistance first)
    return chartData.sort((a, b) => b.rate - a.rate);
  };

  // Custom label component for low sample size indicator
  const LowSampleLabel = (props: any) => {
    const { x, y, width, payload } = props;
    
    if (!payload) return null;
    
    const total = payload.total || payload.payload?.total;
    
    if (total && total <= 30) {
      return (
        <text
          x={x + width / 2}
          y={y - 8}
          fill="#dc2626"
          textAnchor="middle"
          fontSize="18"
          fontWeight="bold"
        >
          *
        </text>
      );
    }
    return null;
  };

  const chartData = getResistanceProfileData();

  return (
    <Card className="mx-[0px] my-[24px]">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-medium">Resistance Rates for Priority Pathogen-Antibiotic Combinations</CardTitle>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
            onClick={() => {
              console.log('Download Resistance Priority chart data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Critical resistance surveillance data for WHO priority pathogens • High-risk pathogen-antibiotic combinations (% resistance)
        </p>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Filter Controls */}
        <div className="mt-[0px] bg-gray-50 rounded-lg p-4 border mr-[0px] mb-[24px] ml-[0px]">
          <div className="flex items-center gap-4">
            <div className="flex-shrink-0">
              <TooltipComponent>
                <TooltipTrigger asChild>
                  <h3 className="font-semibold text-gray-900 text-sm cursor-help">Filter Resistance Data:</h3>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Dynamic filters from AMR data columns</p>
                </TooltipContent>
              </TooltipComponent>
            </div>
            
            {/* Filter Type */}
            <div className="flex-1">
              <SearchableSelect
                value={filterType}
                onValueChange={setFilterType}
                options={filterTypeOptions}
                placeholder="Search filter type..."
                className="w-full text-sm"
              />
            </div>

            {/* Filter Value */}
            <div className="flex-1">
              <SearchableSelect
                value={filterValue}
                onValueChange={setFilterValue}
                options={getFilterValueOptions(filterType)}
                disabled={!filterType}
                placeholder={!filterType ? "Select type first" : "Search value..."}
                className="w-full text-sm"
              />
            </div>

            {/* Add Filter Button */}
            <button
              onClick={filterHelpers.addFilter}
              disabled={!filterType || !filterValue}
              className="px-4 py-2 bg-gray-600 text-white rounded text-sm font-medium disabled:bg-gray-300 disabled:cursor-not-allowed hover:bg-gray-700 transition-colors whitespace-nowrap"
            >
              Add Filter
            </button>
          </div>
        </div>

        {/* Active Filters Display */}
        {activeFilters.length > 0 && (
          <div className="mb-[20px] w-full">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-gray-700">
                Active Filters ({activeFilters.length})
              </span>
              <button
                onClick={filterHelpers.clearAllFilters}
                className="text-sm text-blue-600 hover:text-blue-800 underline"
              >
                Clear All
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeFilters.map((filter, index) => (
                <div
                  key={index}
                  className="inline-flex items-center gap-1.5 bg-gray-100 text-gray-800 px-2.5 py-1 rounded-full text-xs font-medium"
                >
                  <span>{filter.label}</span>
                  <button
                    onClick={() => filterHelpers.removeFilter(index)}
                    className="text-gray-600 hover:text-gray-800 transition-colors"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg">
            <AlertCircle className="h-4 w-4 text-red-500" />
            <span className="text-sm text-red-700">{error}</span>
          </div>
        )}

        {/* Color-Coded Risk Level Legend */}
        <div className="flex items-center gap-8 pt-1">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: '#16a34a' }}></div>
            <span className="text-sm">Low Resistance Risk (&lt;20%)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: '#eab308' }}></div>
            <span className="text-sm">Moderate Resistance Risk (20-39%)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: '#dc2626' }}></div>
            <span className="text-sm">High Resistance Risk (&ge;40%)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-red-600">*</span>
            <span className="text-sm">Small Sample Size (≤30 isolates)</span>
          </div>
        </div>

        {/* Chart Container */}
        <div id="resistance-chart-container" className="h-[550px] px-[0px] py-[16px] p-[0px]">
          {isLoading && (
            <div className="flex items-center justify-center h-full">
              <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
              <span className="ml-2 text-gray-500">Loading resistance data...</span>
            </div>
          )}
          
          {!isLoading && chartData.length === 0 && (
            <div className="flex items-center justify-center h-full">
              <div className="text-gray-500 text-center">
                <AlertCircle className="h-8 w-8 mx-auto mb-2 text-gray-400" />
                <p>No resistance data available</p>
                <p className="text-sm">Try adjusting your filters or check the data source</p>
              </div>
            </div>
          )}

          {!isLoading && chartData.length > 0 && (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 20, left: 50, bottom: 100 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                <XAxis 
                  dataKey="displayName" 
                  angle={-45}
                  textAnchor="end"
                  height={20}
                  interval={0}
                  fontSize={10}
                  tick={{ fontSize: 10, fill: '#374151' }}
                  axisLine={{ stroke: '#d1d5db' }}
                  tickLine={{ stroke: '#d1d5db' }}
                />
                <YAxis 
                  label={{ 
                    value: 'Resistance Rate (%)', 
                    angle: -90, 
                    position: 'insideLeft',
                    style: { textAnchor: 'middle', fill: '#374151', fontSize: '12px' }
                  }}
                  domain={[0, 100]}
                  ticks={[0, 20, 40, 60, 80, 100]}
                  fontSize={11}
                  tick={{ fill: '#374151' }}
                  axisLine={{ stroke: '#d1d5db' }}
                  tickLine={{ stroke: '#d1d5db' }}
                />
                <Tooltip 
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    
                    const data = payload[0].payload;
                    const rate = data.rate;
                    const riskLevel = rate < 20 ? 'Low risk' : rate < 40 ? 'Moderate risk' : 'High risk';
                    const riskColor = getResistanceAlertColor(rate);
                    const totalTested = data.total || 0;
                    const resistant = data.resistant || 0;
                    const isSmallSample = totalTested <= 30;
                    
                    return (
                      <div className="bg-white p-3 border border-gray-300 rounded shadow-lg max-w-xs">
                        <p className="font-semibold text-gray-900 mb-1 italic">{formatOrganismName(data.organism)}</p>
                        <p className="text-sm text-gray-600 mb-2">{data.antibiotic}</p>
                        <p className="text-sm text-gray-900">
                          <span className="font-semibold" style={{ color: riskColor }}>{rate}%</span> resistance rate <span style={{ color: riskColor }}>({riskLevel})</span>
                        </p>
                        <p className="text-xs text-gray-600 mt-1">
                          {resistant} resistant / {totalTested} total tested
                        </p>
                        {isSmallSample && (
                          <div className="mt-2 pt-2 border-t border-gray-200">
                            <p className="text-xs text-orange-600 font-medium flex items-center gap-1">
                              <span className="text-orange-500 text-sm">⚠️</span>
                              N &lt; 30 - interpret with caution
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar 
                  dataKey="rate" 
                  radius={[2, 2, 0, 0]}
                  stroke="none"
                >
                  {chartData.map((entry, index) => (
                    <Cell 
                      key={`cell-${index}`} 
                      fill={entry.total <= 30 ? entry.color + '99' : entry.color}
                    />
                  ))}
                  <LabelList content={LowSampleLabel} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-gray-200 m-[0px]">
          <p className="text-xs text-gray-500">
            AMR surveillance data; WHO priority pathogen-antibiotic combinations monitoring.
            {activeFilters.length > 0 && ` • Showing filtered data (${chartData.length} combinations)`}
            {activeFilters.length === 0 && ' • Showing national surveillance data across all facilities'}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}