import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { Download, ChevronDown, Check, Loader2, AlertCircle } from 'lucide-react';
import { LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip } from 'recharts';
import { cn } from './ui/utils';

interface ResistanceTrend {
  organism: string;
  antibiotic: string;
  trends: Array<{
    year: number;
    resistance: number;
    specimens?: number;
  }>;
  currentResistance: number;
  trendInfo: {
    direction: 'increasing' | 'decreasing' | 'stable';
    color: string;
  };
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
      "SPECIMEN DATE"?: string;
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

// Priority pathogen-antibiotic combinations
const priorityCombinations = [
  { organism: 'Acinetobacter baumannii', antibiotic: 'Carbapenems', organismCode: 'ac-', antibioticCodes: ['IPM ND10', 'MEM ND10'] },
  { organism: 'Escherichia coli', antibiotic: '3G Cephalosporins', organismCode: 'eco', antibioticCodes: ['CTX ND30', 'CAZ ND30', 'CRO ND30'] },
  { organism: 'Escherichia coli', antibiotic: 'Carbapenems', organismCode: 'eco', antibioticCodes: ['IPM ND10', 'MEM ND10'] },
  { organism: 'Enterococci', antibiotic: 'Vancomycin', organismCode: ['efa', 'efm'], antibioticCodes: ['VAN ND30'] },
  { organism: 'Klebsiella pneumoniae', antibiotic: '3G Cephalosporins', organismCode: 'kpn', antibioticCodes: ['CTX ND30', 'CAZ ND30', 'CRO ND30'] },
  { organism: 'Klebsiella pneumoniae', antibiotic: 'Aminoglycosides', organismCode: 'kpn', antibioticCodes: ['GEN ND10', 'AMK ND30', 'TOB ND10'] },
  { organism: 'Klebsiella pneumoniae', antibiotic: 'Carbapenems', organismCode: 'kpn', antibioticCodes: ['IPM ND10', 'MEM ND10'] },
  { organism: 'Klebsiella pneumoniae', antibiotic: 'Fluoroquinolones', organismCode: 'kpn', antibioticCodes: ['CIP ND5', 'NOR ND10', 'OFX ND5'] },
  { organism: 'Pseudomonas aeruginosa', antibiotic: 'Carbapenems', organismCode: 'pae', antibioticCodes: ['IPM ND10', 'MEM ND10'] },
  { organism: 'Staphylococcus aureus', antibiotic: 'Methicillin', organismCode: 'sau', antibioticCodes: ['OXA ND1', 'FOX ND30'] },
  { organism: 'Streptococcus pneumoniae', antibiotic: '3G Cephalosporins', organismCode: 'spp', antibioticCodes: ['CTX ND30', 'CRO ND30'] },
  { organism: 'Streptococcus pneumoniae', antibiotic: 'Penicillin', organismCode: 'spp', antibioticCodes: ['PEN ND10'] }
];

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

// Get resistance alert color based on percentage
const getResistanceAlertColor = (percentage: number): string => {
  if (percentage < 20) return '#16a34a'; // Green
  if (percentage < 40) return '#eab308'; // Yellow
  return '#dc2626'; // Red
};

// Get trend direction and color
const getTrendInfo = (trends: { year: number; resistance: number }[]) => {
  if (trends.length < 2) return { direction: 'stable', color: '#6b7280' };
  
  const firstValue = trends[0].resistance;
  const lastValue = trends[trends.length - 1].resistance;
  const change = lastValue - firstValue;
  
  if (change > 5) return { direction: 'increasing', color: '#dc2626' };
  if (change < -5) return { direction: 'decreasing', color: '#16a34a' };
  return { direction: 'stable', color: '#6b7280' };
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
    'PEN ND10': 28,  // Penicillin (for S. pneumoniae)
    'CRO ND30': 19   // Ceftriaxone
  };

  const breakpoint = resistanceBreakpoints[antibiotic];
  return breakpoint ? numericValue <= breakpoint : numericValue <= 15; // Default breakpoint
};

// Extract year from date string
const extractYear = (dateString: string | undefined): number | null => {
  if (!dateString) return null;
  
  try {
    const date = new Date(dateString);
    return date.getFullYear();
  } catch {
    return null;
  }
};

// Calculate resistance trends from raw data
const calculateResistanceTrends = (rows: any[], organismCode: string | string[], antibioticCodes: string[], organismName: string, antibioticName: string): ResistanceTrend | null => {
  const organismCodes = Array.isArray(organismCode) ? organismCode : [organismCode];
  
  // Filter rows for the specific organism(s)
  const relevantRows = rows.filter(row => 
    organismCodes.includes(row.ORGANISM) && 
    row['SPECIMEN DATE'] // Only include rows with specimen date
  );
  
  if (relevantRows.length === 0) return null;
  
  // Group by year
  const yearData: { [year: number]: { tested: number; resistant: number } } = {};
  
  relevantRows.forEach(row => {
    const year = extractYear(row['SPECIMEN DATE']);
    if (!year) return;
    
    if (!yearData[year]) {
      yearData[year] = { tested: 0, resistant: 0 };
    }
    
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
      yearData[year].tested++;
      if (resistantToAny) {
        yearData[year].resistant++;
      }
    }
  });
  
  // Convert to trends array
  const trends = Object.entries(yearData)
    .map(([year, data]) => ({
      year: parseInt(year),
      resistance: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
      specimens: data.tested
    }))
    .filter(trend => trend.specimens > 0) // Only include years with data
    .sort((a, b) => a.year - b.year);
  
  if (trends.length === 0) return null;
  
  const currentResistance = trends[trends.length - 1].resistance;
  const trendInfo = getTrendInfo(trends);
  
  return {
    organism: organismName,
    antibiotic: antibioticName,
    trends,
    currentResistance,
    trendInfo
  };
};

// Standardized filter options
const filterTypeOptions = [
  { value: 'SEX', label: 'Sex' },
  { value: 'PATIENT_TYPE', label: 'Patient Type' },
  { value: 'WARD_TYPE', label: 'Ward Type' },
  { value: 'SPECIMEN_TYPE', label: 'Specimen Type' }
];

export const AMR_Human_Overview_PrioritySpark = React.memo(function AMR_Human_Overview_PrioritySpark() {
  const [activeFilters, setActiveFilters] = useState<Filter[]>([]);
  const [filterType, setFilterType] = useState<string>("");
  const [filterValue, setFilterValue] = useState<string>("");
  const [typeOpen, setTypeOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const [resistanceTrends, setResistanceTrends] = useState<ResistanceTrend[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mock filter value options
  const filterValueOptions: Record<string, FilterValueOption[]> = {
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

  // Fetch AMR data and calculate resistance trends
  const fetchResistanceTrendData = async () => {
    try {
      setIsLoading(true);
      setError(null);
      
      console.log('Fetching AMR data for resistance trend calculations...');
      
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview');
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data: AMRData = await response.json();
      console.log('AMR data received for trend calculations:', data);
      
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

      console.log(`Processing ${filteredRows.length} rows for trend analysis`);

      // Calculate resistance trends for all priority combinations
      const calculatedTrends: ResistanceTrend[] = [];
      
      priorityCombinations.forEach(combo => {
        const trend = calculateResistanceTrends(
          filteredRows, 
          combo.organismCode, 
          combo.antibioticCodes, 
          combo.organism, 
          combo.antibiotic
        );
        
        if (trend) {
          calculatedTrends.push(trend);
        }
      });

      console.log('Calculated resistance trends:', calculatedTrends);
      setResistanceTrends(calculatedTrends);
      
    } catch (err) {
      console.error('Error fetching resistance trend data:', err);
      setError(err instanceof Error ? err.message : 'Failed to load resistance trend data');
      
      // Fallback to mock data if API fails
      const mockTrends: ResistanceTrend[] = [
        {
          organism: 'Escherichia coli',
          antibiotic: '3G Cephalosporins',
          trends: [
            { year: 2020, resistance: 28, specimens: 150 },
            { year: 2021, resistance: 32, specimens: 180 },
            { year: 2022, resistance: 35, specimens: 200 },
            { year: 2023, resistance: 38, specimens: 220 }
          ],
          currentResistance: 38,
          trendInfo: { direction: 'increasing', color: '#dc2626' }
        },
        {
          organism: 'Staphylococcus aureus',
          antibiotic: 'Methicillin',
          trends: [
            { year: 2020, resistance: 42, specimens: 120 },
            { year: 2021, resistance: 39, specimens: 130 },
            { year: 2022, resistance: 36, specimens: 140 },
            { year: 2023, resistance: 33, specimens: 150 }
          ],
          currentResistance: 33,
          trendInfo: { direction: 'decreasing', color: '#16a34a' }
        },
        {
          organism: 'Klebsiella pneumoniae',
          antibiotic: 'Carbapenems',
          trends: [
            { year: 2020, resistance: 15, specimens: 80 },
            { year: 2021, resistance: 18, specimens: 90 },
            { year: 2022, resistance: 22, specimens: 100 },
            { year: 2023, resistance: 25, specimens: 110 }
          ],
          currentResistance: 25,
          trendInfo: { direction: 'increasing', color: '#dc2626' }
        }
      ];
      
      setResistanceTrends(mockTrends);
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch data when filters change
  useEffect(() => {
    fetchResistanceTrendData();
  }, [activeFilters]);

  // Filter helper functions
  const filterHelpers = {
    addFilter: () => {
      if (filterType && filterValue) {
        const typeOption = filterTypeOptions.find(opt => opt.value === filterType);
        const valueOptions = filterValueOptions[filterType] || [];
        const valueOption = valueOptions.find(opt => opt.value === filterValue);
        
        if (typeOption && valueOption) {
          const newFilter: Filter = {
            type: filterType,
            value: filterValue,
            label: `${typeOption.label}: ${valueOption.label}`
          };
          
          // Check if filter already exists
          const exists = activeFilters.some(f => f.type === filterType && f.value === filterValue);
          if (!exists) {
            setActiveFilters([...activeFilters, newFilter]);
          }
        }
        
        setFilterType("");
        setFilterValue("");
      }
    },
    
    removeFilter: (index: number) => {
      setActiveFilters(activeFilters.filter((_, i) => i !== index));
    },
    
    clearAllFilters: () => {
      setActiveFilters([]);
    }
  };

  // Get filter value options for selected type
  const getFilterValueOptionsForType = (type: string): FilterValueOption[] => {
    return filterValueOptions[type] || [];
  };

  // Sort trends by current resistance rate (highest first)
  const sortedTrends = useMemo(() => {
    return [...resistanceTrends].sort((a, b) => b.currentResistance - a.currentResistance);
  }, [resistanceTrends]);

  // Custom tooltip for sparklines
  const SparklineTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-white p-2 border border-gray-300 rounded shadow-sm text-xs">
          <p className="font-medium">{label}</p>
          <p>Resistance: {data.resistance.toFixed(1)}%</p>
          <p>Specimens: {data.specimens || 'N/A'}</p>
        </div>
      );
    }
    return null;
  };

  return (
    <Card className="mx-[0px] my-[24px]">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-medium">Resistance Trends: Priority Pathogen-Antibiotic Combinations</CardTitle>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
            onClick={() => {
              console.log('Download resistance trends data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Temporal resistance patterns for WHO priority pathogens • Multi-year surveillance trends
        </p>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Filter Controls */}
        <div className="mt-[0px] bg-gray-50 rounded-lg p-4 border mr-[0px] mb-[24px] ml-[0px]">
          <div className="flex items-center gap-4">
            <div className="flex-shrink-0">
              <h3 className="font-semibold text-gray-900 text-sm">Filter Trends:</h3>
            </div>
            
            {/* Filter Type */}
            <div className="flex-1">
              <Popover open={typeOpen} onOpenChange={setTypeOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={typeOpen}
                    className="w-full justify-between text-sm"
                  >
                    {filterType ? filterTypeOptions.find(opt => opt.value === filterType)?.label : "Select filter type..."}
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0">
                  <Command>
                    <CommandInput placeholder="Search filter type..." />
                    <CommandList>
                      <CommandEmpty>No filter type found.</CommandEmpty>
                      <CommandGroup>
                        {filterTypeOptions.map((option) => (
                          <CommandItem
                            key={option.value}
                            value={option.value}
                            onSelect={(currentValue) => {
                              setFilterType(currentValue === filterType ? "" : currentValue);
                              setTypeOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                filterType === option.value ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {option.label}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {/* Filter Value */}
            <div className="flex-1">
              <Popover open={valueOpen} onOpenChange={setValueOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={valueOpen}
                    className="w-full justify-between text-sm"
                    disabled={!filterType}
                  >
                    {filterValue ? getFilterValueOptionsForType(filterType).find(opt => opt.value === filterValue)?.label : "Select value..."}
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0">
                  <Command>
                    <CommandInput placeholder="Search value..." />
                    <CommandList>
                      <CommandEmpty>No value found.</CommandEmpty>
                      <CommandGroup>
                        {getFilterValueOptionsForType(filterType).map((option) => (
                          <CommandItem
                            key={option.value}
                            value={option.value}
                            onSelect={(currentValue) => {
                              setFilterValue(currentValue === filterValue ? "" : currentValue);
                              setValueOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                filterValue === option.value ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {option.label}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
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

        {/* Loading State */}
        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            <span className="ml-2 text-gray-500">Loading resistance trends...</span>
          </div>
        )}

        {/* Resistance Trends Grid */}
        {!isLoading && sortedTrends.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedTrends.map((trend, index) => (
              <div key={index} className="bg-white border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-sm italic text-gray-900">
                      {formatOrganismName(trend.organism)}
                    </h3>
                    <p className="text-xs text-gray-600">{trend.antibiotic}</p>
                  </div>
                  <div className="text-right">
                    <div 
                      className="text-lg font-bold" 
                      style={{ color: getResistanceAlertColor(trend.currentResistance) }}
                    >
                      {trend.currentResistance.toFixed(1)}%
                    </div>
                    <div 
                      className="text-xs capitalize"
                      style={{ color: trend.trendInfo.color }}
                    >
                      {trend.trendInfo.direction}
                    </div>
                  </div>
                </div>
                
                {/* Sparkline Chart */}
                <div className="h-16">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trend.trends}>
                      <Line 
                        type="monotone" 
                        dataKey="resistance" 
                        stroke={trend.trendInfo.color}
                        strokeWidth={2}
                        dot={{ fill: trend.trendInfo.color, r: 2 }}
                        activeDot={{ r: 4 }}
                      />
                      <Tooltip content={<SparklineTooltip />} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                
                {/* Year Labels */}
                <div className="flex justify-between text-xs text-gray-500 mt-1">
                  {trend.trends.map((point, idx) => (
                    <span key={idx}>{point.year}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* No Data State */}
        {!isLoading && sortedTrends.length === 0 && (
          <div className="text-center py-12 text-gray-500">
            <AlertCircle className="h-8 w-8 mx-auto mb-2 text-gray-400" />
            <p>No resistance trend data available</p>
            <p className="text-sm">Try adjusting your filters or check the data source</p>
          </div>
        )}

        {/* Footer */}
        <div className="pt-4 border-t border-gray-200 m-[0px]">
          <p className="text-xs text-gray-500">
            Multi-year resistance surveillance trends for WHO priority pathogen-antibiotic combinations
            {activeFilters.length > 0 && ` • Showing filtered data (${sortedTrends.length} combinations)`}
            {activeFilters.length === 0 && ' • Showing all available surveillance data'}
          </p>
        </div>
      </CardContent>
    </Card>
  );
});