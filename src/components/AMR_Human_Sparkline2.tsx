import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { Download, ChevronDown, Check, Loader2, AlertCircle } from 'lucide-react';
import { LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn } from './ui/utils';

interface ResistanceTrend {
  year: number;
  resistance: number;
  specimens: number;
  total_tested: number;
  resistant_count?: number;
}

interface SparklineCombo {
  organism: string;
  antibiotic: string;
  formula: string;
  currentResistance: number;
  trends: ResistanceTrend[];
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

// Trend analysis helper
const analyzeTrend = (trendData: ResistanceTrend[]) => {
  if (trendData.length < 2) {
    return { direction: 'stable', color: '#6b7280' };
  }

  const validData = trendData.filter(d => d.resistance !== null && d.resistance !== undefined);
  if (validData.length < 2) {
    return { direction: 'stable', color: '#6b7280' };
  }

  const firstValue = validData[0].resistance;
  const lastValue = validData[validData.length - 1].resistance;
  const change = lastValue - firstValue;

  if (Math.abs(change) < 5) { // Less than 5% change is considered stable
    return { direction: 'stable', color: '#6b7280' };
  } else if (change > 0) {
    return { direction: 'increasing', color: '#dc2626' };
  } else {
    return { direction: 'decreasing', color: '#16a34a' };
  }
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
const calculateResistanceTrends = (rows: any[], organismCode: string | string[], antibioticCodes: string[], organismName: string, antibioticName: string): SparklineCombo | null => {
  const organismCodes = Array.isArray(organismCode) ? organismCode : [organismCode];
  
  // Filter rows for the specific organism(s) with specimen date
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
  const trends: ResistanceTrend[] = Object.entries(yearData)
    .map(([year, data]) => ({
      year: parseInt(year),
      resistance: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
      specimens: data.tested,
      total_tested: data.tested,
      resistant_count: data.resistant
    }))
    .filter(trend => trend.specimens > 0) // Only include years with data
    .sort((a, b) => a.year - b.year);
  
  if (trends.length === 0) return null;
  
  const currentResistance = trends[trends.length - 1].resistance;
  const trendInfo = analyzeTrend(trends);
  
  return {
    organism: organismName,
    antibiotic: antibioticName,
    formula: `${organismName.toUpperCase().replace(/ /g, '_')}_${antibioticName.toUpperCase().replace(/ /g, '_')}`,
    currentResistance,
    trends,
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

export function AMR_Human_Sparkline2() {
  const [activeFilters, setActiveFilters] = useState<Filter[]>([]);
  const [filterType, setFilterType] = useState<string>("");
  const [filterValue, setFilterValue] = useState<string>("");
  const [typeOpen, setTypeOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const [sparklineData, setSparklineData] = useState<SparklineCombo[]>([]);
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
      const calculatedTrends: SparklineCombo[] = [];
      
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

      // Sort by current resistance rate (highest first)
      calculatedTrends.sort((a, b) => b.currentResistance - a.currentResistance);

      console.log('Calculated resistance trends:', calculatedTrends);
      setSparklineData(calculatedTrends);
      
    } catch (err) {
      console.error('Error fetching resistance trend data:', err);
      setError(err instanceof Error ? err.message : 'Failed to load resistance trend data');
      
      // Fallback to mock data if API fails
      const mockTrends: SparklineCombo[] = [
        {
          organism: 'Escherichia coli',
          antibiotic: '3G Cephalosporins',
          formula: 'E_COLI_3G_CEPHALOSPORINS',
          currentResistance: 38,
          trends: [
            { year: 2020, resistance: 28, specimens: 150, total_tested: 150 },
            { year: 2021, resistance: 32, specimens: 180, total_tested: 180 },
            { year: 2022, resistance: 35, specimens: 200, total_tested: 200 },
            { year: 2023, resistance: 38, specimens: 220, total_tested: 220 }
          ],
          trendInfo: { direction: 'increasing', color: '#dc2626' }
        },
        {
          organism: 'Staphylococcus aureus',
          antibiotic: 'Methicillin',
          formula: 'S_AUREUS_METHICILLIN',
          currentResistance: 33,
          trends: [
            { year: 2020, resistance: 42, specimens: 120, total_tested: 120 },
            { year: 2021, resistance: 39, specimens: 130, total_tested: 130 },
            { year: 2022, resistance: 36, specimens: 140, total_tested: 140 },
            { year: 2023, resistance: 33, specimens: 150, total_tested: 150 }
          ],
          trendInfo: { direction: 'decreasing', color: '#16a34a' }
        },
        {
          organism: 'Klebsiella pneumoniae',
          antibiotic: 'Carbapenems',
          formula: 'K_PNEUMONIAE_CARBAPENEMS',
          currentResistance: 25,
          trends: [
            { year: 2020, resistance: 15, specimens: 80, total_tested: 80 },
            { year: 2021, resistance: 18, specimens: 90, total_tested: 90 },
            { year: 2022, resistance: 22, specimens: 100, total_tested: 100 },
            { year: 2023, resistance: 25, specimens: 110, total_tested: 110 }
          ],
          trendInfo: { direction: 'increasing', color: '#dc2626' }
        },
        {
          organism: 'Pseudomonas aeruginosa',
          antibiotic: 'Carbapenems',
          formula: 'P_AERUGINOSA_CARBAPENEMS',
          currentResistance: 28,
          trends: [
            { year: 2020, resistance: 22, specimens: 90, total_tested: 90 },
            { year: 2021, resistance: 25, specimens: 95, total_tested: 95 },
            { year: 2022, resistance: 27, specimens: 100, total_tested: 100 },
            { year: 2023, resistance: 28, specimens: 105, total_tested: 105 }
          ],
          trendInfo: { direction: 'increasing', color: '#dc2626' }
        }
      ];
      
      setSparklineData(mockTrends);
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

  // Custom tooltip for sparklines
  const SparklineTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      const isLowSample = data.specimens < 30;
      
      return (
        <div className="bg-white border border-gray-300 rounded-lg shadow-lg p-3 text-sm">
          <div className="font-medium text-gray-900 mb-1">
            {data.year}
          </div>
          <div className="space-y-1">
            <div style={{ color: getResistanceAlertColor(data.resistance) }}>
              <span className="font-medium">{data.resistance.toFixed(1)}%</span> resistance
            </div>
            <div className="text-gray-600 text-xs">
              {data.resistant_count || Math.round(data.resistance * data.specimens / 100)}/{data.specimens} isolates
            </div>
            {isLowSample && (
              <div className="text-amber-600 text-xs">
                ⚠ Low sample size
              </div>
            )}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-medium">Resistance Trends for Priority Pathogen-Antibiotic Combinations</CardTitle>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
            onClick={() => {
              console.log('Download sparkline data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Resistance percentage trends over time for priority pathogen-antibiotic combinations • Surveillance monitoring
        </p>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Filter Controls */}
        <div className="mb-6 bg-gray-50 rounded-lg p-4 border">
          <div className="flex items-center gap-4">
            <h3 className="font-semibold text-gray-900 text-sm">Filter Resistance Data:</h3>
            
            {/* Filter Type */}
            <div className="flex-1">
              <Popover open={typeOpen} onOpenChange={setTypeOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={typeOpen}
                    className="w-full justify-between text-sm h-10"
                  >
                    {filterType
                      ? filterTypeOptions.find((option) => option.value === filterType)?.label
                      : "Select filter type..."}
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search filter types..." className="h-9" />
                    <CommandList>
                      <CommandEmpty>No filter type found.</CommandEmpty>
                      <CommandGroup>
                        {filterTypeOptions.map((option) => (
                          <CommandItem
                            key={option.value}
                            value={option.value}
                            onSelect={(currentValue) => {
                              setFilterType(currentValue === filterType ? "" : currentValue);
                              setFilterValue("");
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
                    disabled={!filterType}
                    className="w-full justify-between text-sm h-10"
                  >
                    {filterValue
                      ? getFilterValueOptionsForType(filterType).find((option) => option.value === filterValue)?.label
                      : filterType ? "Select value..." : "Select type first"}
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search values..." className="h-9" />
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

        {/* Loading indicator */}
        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            <span className="ml-2 text-gray-500">Loading resistance trend data...</span>
          </div>
        )}

        {/* Sparkline Grid */}
        {!isLoading && sparklineData.length > 0 && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {sparklineData.map((combo, index) => (
                <div key={index} className="border rounded-lg p-3 bg-white hover:shadow-md transition-shadow relative">
                  {/* Resistance Percentage - Upper Right Corner */}
                  <div className="absolute top-2 right-2 flex items-center gap-1">
                    <span 
                      className="text-lg font-bold"
                      style={{ color: getResistanceAlertColor(combo.currentResistance) }}
                    >
                      {combo.currentResistance.toFixed(1)}%
                    </span>
                    <div 
                      className="text-xs font-medium"
                      style={{ color: combo.trendInfo.color }}
                    >
                      {combo.trendInfo.direction === 'increasing' && '↗'}
                      {combo.trendInfo.direction === 'decreasing' && '↘'}
                      {combo.trendInfo.direction === 'stable' && '→'}
                    </div>
                  </div>

                  {/* Header - Optimized for More Space */}
                  <div className="mb-2 pr-16">
                    <div className="text-sm font-medium text-gray-900 mb-1">
                      <em>{formatOrganismName(combo.organism)}</em>
                    </div>
                    <div className="text-xs text-gray-600">
                      vs {combo.antibiotic}
                    </div>
                  </div>

                  {/* Sparkline Chart */}
                  <div className="h-20 w-full relative">
                    <div className="absolute -left-1 top-0 bottom-0 flex flex-col justify-between text-xs text-gray-400">
                      <span>100</span>
                      <span>50</span>
                      <span>0</span>
                    </div>
                    <div className="ml-6 h-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart 
                          data={combo.trends}
                          margin={{ top: 2, right: 2, left: 2, bottom: 2 }}
                        >
                          <XAxis 
                            dataKey="year"
                            type="number"
                            scale="linear"
                            domain={['dataMin', 'dataMax']}
                            hide
                          />
                          <YAxis 
                            domain={[0, 100]}
                            hide
                          />
                          <Line 
                            type="monotone" 
                            dataKey="resistance" 
                            stroke={combo.trendInfo.color}
                            strokeWidth={2.5}
                            dot={(props) => {
                              const { payload, cx, cy } = props;
                              const isLowSample = payload.specimens < 30;
                              
                              return (
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={2}
                                  fill={isLowSample ? '#9ca3af' : getResistanceAlertColor(payload.resistance)}
                                  stroke={isLowSample ? '#6b7280' : getResistanceAlertColor(payload.resistance)}
                                  strokeWidth={0.8}
                                  style={{ opacity: isLowSample ? 0.6 : 1 }}
                                />
                              );
                            }}
                            activeDot={(props) => {
                              const { payload, cx, cy } = props;
                              const isLowSample = payload.specimens < 30;
                              
                              return (
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={4}
                                  fill={isLowSample ? '#9ca3af' : getResistanceAlertColor(payload.resistance)}
                                  stroke="#fff"
                                  strokeWidth={2}
                                />
                              );
                            }}
                            connectNulls={false}
                          />
                          <Tooltip content={<SparklineTooltip />} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Time Axis */}
                  <div className="flex justify-between text-xs text-gray-500 mt-1 ml-6">
                    <span>{combo.trends[0]?.year}</span>
                    <span className="text-center flex-1 text-gray-400">R% by Year</span>
                    <span>{combo.trends[combo.trends.length - 1]?.year}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Summary Statistics */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
              <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                <div className="text-2xl font-bold text-red-700">
                  {sparklineData.filter(combo => combo.trendInfo.direction === 'increasing').length}
                </div>
                <div className="text-sm text-red-600">Increasing resistance trends</div>
              </div>
              <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <div className="text-2xl font-bold text-green-700">
                  {sparklineData.filter(combo => combo.trendInfo.direction === 'decreasing').length}
                </div>
                <div className="text-sm text-green-600">Decreasing resistance trends</div>
              </div>
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                <div className="text-2xl font-bold text-gray-700">
                  {sparklineData.filter(combo => combo.trendInfo.direction === 'stable').length}
                </div>
                <div className="text-sm text-gray-600">Stable resistance trends</div>
              </div>
            </div>
          </>
        )}

        {/* No Data State */}
        {!isLoading && sparklineData.length === 0 && (
          <div className="text-center py-12 text-gray-500">
            <AlertCircle className="h-8 w-8 mx-auto mb-2 text-gray-400" />
            <p>No resistance trend data available</p>
            <p className="text-sm">Try adjusting your filters or check the data source</p>
          </div>
        )}

        {/* Color-Coded Risk Level Legend */}
        <div className="flex items-center gap-8 pt-4">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: '#16a34a' }}></div>
            <span className="text-sm">Low Resistance (&lt;20%)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: '#eab308' }}></div>
            <span className="text-sm">Moderate Resistance (20-39%)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: '#dc2626' }}></div>
            <span className="text-sm">High Resistance (≥40%)</span>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-gray-200 m-[0px]">
          <p className="text-xs text-gray-500">
            Priority pathogen-antibiotic resistance trend monitoring • Multi-year surveillance data showing resistance percentage changes over time
            {activeFilters.length > 0 && ` • Showing filtered data (${sparklineData.length} combinations)`}
            {activeFilters.length === 0 && ' • Showing all available surveillance data'}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}