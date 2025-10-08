import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { ChevronDown, Check, Loader2, AlertCircle } from 'lucide-react';
import { cn } from './ui/utils';

interface AntibioticProfile {
  antibiotic: string;
  antibioticCode: string;
  totalTested: number;
  susceptible: {
    count: number;
    percentage: number;
  };
  intermediate: {
    count: number;
    percentage: number;
  };
  resistant: {
    count: number;
    percentage: number;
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
      [key: string]: any;
    }>;
  };
}

interface Filter {
  type: string;
  value: string;
  label: string;
}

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

// Check if an isolate is intermediate based on disk diffusion zone diameter
const isIntermediate = (zoneDiameter: string | number | undefined, antibiotic: string): boolean => {
  if (zoneDiameter === undefined || zoneDiameter === '' || zoneDiameter === null) return false;
  
  const numericValue = typeof zoneDiameter === 'string' ? parseInt(zoneDiameter) : zoneDiameter;
  if (isNaN(numericValue)) return false;

  // Intermediate breakpoints based on CLSI guidelines (simplified)
  const intermediateBreakpoints: { [key: string]: { min: number; max: number } } = {
    'AMP ND10': { min: 14, max: 16 },
    'CTX ND30': { min: 23, max: 25 },
    'CIP ND5': { min: 16, max: 20 },
    'GEN ND10': { min: 13, max: 14 },
    'CAZ ND30': { min: 18, max: 20 },
    'IPM ND10': { min: 20, max: 22 },
    'MEM ND10': { min: 20, max: 22 },
    'VAN ND30': { min: 15, max: 16 },
    'ERY ND15': { min: 14, max: 22 },
    'TCY ND30': { min: 15, max: 18 },
    'OXA ND1': { min: 11, max: 12 },
    'SXT ND1 2': { min: 11, max: 15 },
    'AMC ND20': { min: 14, max: 17 },
    'FOX ND30': { min: 15, max: 17 },
  };

  const breakpoint = intermediateBreakpoints[antibiotic];
  if (!breakpoint) {
    // Default intermediate range if not specified
    return numericValue > 15 && numericValue <= 20;
  }
  
  return numericValue >= breakpoint.min && numericValue <= breakpoint.max;
};

// Get antibiotic display name
const getAntibioticDisplayName = (code: string): string => {
  const antibioticMap: { [key: string]: string } = {
    'AMP ND10': 'Ampicillin',
    'CTX ND30': 'Cefotaxime',
    'CIP ND5': 'Ciprofloxacin',
    'GEN ND10': 'Gentamicin',
    'CAZ ND30': 'Ceftazidime',
    'IPM ND10': 'Imipenem',
    'MEM ND10': 'Meropenem',
    'VAN ND30': 'Vancomycin',
    'ERY ND15': 'Erythromycin',
    'TCY ND30': 'Tetracycline',
    'OXA ND1': 'Oxacillin',
    'SXT ND1 2': 'Trimethoprim/Sulfa',
    'AMC ND20': 'Amoxicillin/Clavulanate',
    'FOX ND30': 'Cefoxitin'
  };
  return antibioticMap[code] || code;
};

export function AMR_Human_Amb_AllProfiles() {
  const [data, setData] = useState<AntibioticProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  
  // Filter state management
  const [filterType, setFilterType] = useState<string>('');
  const [filterValue, setFilterValue] = useState<string>('');
  const [typeOpen, setTypeOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Filter[]>([]);

  // Standardized filter options
  const filterTypeOptions = [
    { value: 'SEX', label: 'Sex' },
    { value: 'PATIENT_TYPE', label: 'Patient Type' },
    { value: 'WARD_TYPE', label: 'Ward Type' },
    { value: 'SPECIMEN_TYPE', label: 'Specimen Type' }
  ];

  // Mock filter value options
  const filterValueOptions: Record<string, Array<{value: string, label: string}>> = {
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

  // Calculate antibiotic profiles from AMR data
  const calculateAntibioticProfiles = async (): Promise<AntibioticProfile[]> => {
    try {
      setLoading(true);
      setError(null);
      
      console.log('Fetching AMR data for antibiotic profile calculations...');
      
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview');
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const amrData: AMRData = await response.json();
      console.log('AMR data received for antibiotic profile calculations:', amrData);
      
      if (!amrData.success || !amrData.data || !amrData.data.rows) {
        throw new Error('Invalid data format from API');
      }

      let filteredRows = amrData.data.rows;

      // Apply active filters
      if (activeFilters.length > 0) {
        filteredRows = filteredRows.filter(row => {
          return activeFilters.every(filter => {
            const rowValue = row[filter.type];
            return rowValue?.toString() === filter.value;
          });
        });
      }

      console.log(`Processing ${filteredRows.length} rows for antibiotic profiles`);

      // Common antibiotics to analyze
      const commonAntibiotics = [
        'AMP ND10', 'CTX ND30', 'CIP ND5', 'GEN ND10', 
        'CAZ ND30', 'IPM ND10', 'MEM ND10', 'VAN ND30',
        'ERY ND15', 'TCY ND30', 'OXA ND1', 'SXT ND1 2',
        'AMC ND20', 'FOX ND30'
      ];

      // Calculate profiles for each antibiotic
      const profiles: AntibioticProfile[] = [];

      commonAntibiotics.forEach(antibioticCode => {
        let totalTested = 0;
        let susceptibleCount = 0;
        let intermediateCount = 0;
        let resistantCount = 0;

        filteredRows.forEach(row => {
          const zoneDiameter = row[antibioticCode];
          
          // Only count if antibiotic test was performed
          if (zoneDiameter !== undefined && zoneDiameter !== '' && zoneDiameter !== null) {
            totalTested++;
            
            if (isResistant(zoneDiameter, antibioticCode)) {
              resistantCount++;
            } else if (isIntermediate(zoneDiameter, antibioticCode)) {
              intermediateCount++;
            } else {
              susceptibleCount++;
            }
          }
        });

        // Only include antibiotics with sufficient data
        if (totalTested >= 10) {
          const susceptiblePercentage = (susceptibleCount / totalTested) * 100;
          const intermediatePercentage = (intermediateCount / totalTested) * 100;
          const resistantPercentage = (resistantCount / totalTested) * 100;

          profiles.push({
            antibiotic: getAntibioticDisplayName(antibioticCode),
            antibioticCode,
            totalTested,
            susceptible: {
              count: susceptibleCount,
              percentage: parseFloat(susceptiblePercentage.toFixed(1))
            },
            intermediate: {
              count: intermediateCount,
              percentage: parseFloat(intermediatePercentage.toFixed(1))
            },
            resistant: {
              count: resistantCount,
              percentage: parseFloat(resistantPercentage.toFixed(1))
            }
          });
        }
      });

      // Sort antibiotics alphabetically by name
      const sortedProfiles = profiles.sort((a, b) => a.antibiotic.localeCompare(b.antibiotic));
      
      console.log('Calculated antibiotic profiles:', sortedProfiles);
      return sortedProfiles;
      
    } catch (err) {
      console.error('Error calculating antibiotic profiles:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Load antibiotic profiles
  const loadAntibioticProfiles = async () => {
    try {
      const profiles = await calculateAntibioticProfiles();
      setData(profiles);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load antibiotic profiles');
      
      // Fallback mock data
      const mockProfiles: AntibioticProfile[] = [
        {
          antibiotic: 'Ampicillin',
          antibioticCode: 'AMP ND10',
          totalTested: 1200,
          susceptible: { count: 420, percentage: 35.0 },
          intermediate: { count: 180, percentage: 15.0 },
          resistant: { count: 600, percentage: 50.0 }
        },
        {
          antibiotic: 'Cefotaxime',
          antibioticCode: 'CTX ND30',
          totalTested: 1100,
          susceptible: { count: 605, percentage: 55.0 },
          intermediate: { count: 165, percentage: 15.0 },
          resistant: { count: 330, percentage: 30.0 }
        },
        {
          antibiotic: 'Ciprofloxacin',
          antibioticCode: 'CIP ND5',
          totalTested: 1000,
          susceptible: { count: 600, percentage: 60.0 },
          intermediate: { count: 150, percentage: 15.0 },
          resistant: { count: 250, percentage: 25.0 }
        },
        {
          antibiotic: 'Gentamicin',
          antibioticCode: 'GEN ND10',
          totalTested: 950,
          susceptible: { count: 665, percentage: 70.0 },
          intermediate: { count: 95, percentage: 10.0 },
          resistant: { count: 190, percentage: 20.0 }
        },
        {
          antibiotic: 'Imipenem',
          antibioticCode: 'IPM ND10',
          totalTested: 800,
          susceptible: { count: 680, percentage: 85.0 },
          intermediate: { count: 64, percentage: 8.0 },
          resistant: { count: 56, percentage: 7.0 }
        },
        {
          antibiotic: 'Trimethoprim/Sulfa',
          antibioticCode: 'SXT ND1 2',
          totalTested: 900,
          susceptible: { count: 540, percentage: 60.0 },
          intermediate: { count: 135, percentage: 15.0 },
          resistant: { count: 225, percentage: 25.0 }
        }
      ];
      
      setData(mockProfiles);
    }
  };

  // Load data on mount and when filters change
  useEffect(() => {
    loadAntibioticProfiles();
  }, [activeFilters]);

  // Filter helpers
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

  // Get filter value options for selected type
  const getFilterValueOptionsForType = (type: string) => {
    return filterValueOptions[type] || [];
  };

  // Prepare data for stacked vertical bar chart
  const chartData = data.map(profile => ({
    antibiotic: profile.antibiotic,
    totalTested: profile.totalTested,
    'Susceptible': profile.susceptible.percentage,
    'Intermediate': profile.intermediate.percentage,
    'Resistant': profile.resistant.percentage,
    // Additional data for tooltips
    susceptibleCount: profile.susceptible.count,
    intermediateCount: profile.intermediate.count,
    resistantCount: profile.resistant.count
  }));

  // Colors following healthcare standards
  const colors = {
    'Susceptible': '#22c55e',    // Green for susceptible
    'Intermediate': '#eab308',   // Yellow for intermediate  
    'Resistant': '#ef4444'       // Red for resistant
  };

  const renderCustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-white p-3 border rounded-lg shadow-lg">
          <p className="font-medium mb-2">{label}</p>
          <p className="text-sm mb-1">Total Tested: {data.totalTested}</p>
          {payload.map((entry: any, index: number) => (
            <div key={index} className="text-sm">
              <span style={{ color: entry.color }}>● </span>
              {entry.dataKey}: {entry.value.toFixed(1)}% 
              {entry.dataKey === 'Susceptible' && ` (${data.susceptibleCount})`}
              {entry.dataKey === 'Intermediate' && ` (${data.intermediateCount})`}
              {entry.dataKey === 'Resistant' && ` (${data.resistantCount})`}
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  // Calculate summary statistics
  const summaryStats = useMemo(() => {
    const totalAntibiotics = data.length;
    const lowResistance = data.filter(profile => profile.resistant.percentage < 20).length;
    const moderateResistance = data.filter(profile => profile.resistant.percentage >= 20 && profile.resistant.percentage < 40).length;
    const highResistance = data.filter(profile => profile.resistant.percentage >= 40).length;
    
    return { totalAntibiotics, lowResistance, moderateResistance, highResistance };
  }, [data]);

  // Show loading state
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Susceptibility Testing Profiles of Antimicrobials</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="w-full h-96 flex items-center justify-center">
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin text-gray-900 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">Loading antibiotic resistance data...</p>
              <p className="text-xs text-muted-foreground mt-1">Processing susceptibility patterns...</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Show error state
  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Susceptibility Testing Profiles of Antimicrobials</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="w-full h-96 flex items-center justify-center">
            <div className="text-center">
              <AlertCircle className="h-8 w-8 text-red-500 mx-auto mb-2" />
              <p className="text-sm text-red-600 mb-2">Error loading data</p>
              <p className="text-xs text-muted-foreground">{error}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Show no data state
  if (!data || data.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Susceptibility Testing Profiles of Antimicrobials</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="w-full h-96 flex items-center justify-center">
            <div className="text-center">
              <p className="text-sm text-muted-foreground">No antibiotic resistance data available</p>
              <p className="text-xs text-muted-foreground">for the selected filters</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Susceptibility Testing Profiles of Antimicrobials</CardTitle>
        <p className="text-sm text-muted-foreground">
          Susceptible/Intermediate/Resistant distribution for {data.length} antibiotics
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
                        {filterTypeOptions.map((option, index) => (
                          <CommandItem
                            key={`type-${option.value}-${index}`}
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
                        {getFilterValueOptionsForType(filterType).map((option, index) => (
                          <CommandItem
                            key={`${filterType}-${option.value}-${index}`}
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

        <div className="w-full">
          {/* Color Legend */}
          <div className="flex justify-center mb-4 gap-6">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: colors.Susceptible }}></div>
              <span className="text-sm">Susceptible (S)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: colors.Intermediate }}></div>
              <span className="text-sm">Intermediate (I)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: colors.Resistant }}></div>
              <span className="text-sm">Resistant (R)</span>
            </div>
          </div>
          
          <div className="h-[500px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{
                  top: 20,
                  right: 30,
                  left: 20,
                  bottom: 20,
                }}
              >
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis 
                  dataKey="antibiotic"
                  angle={-45}
                  textAnchor="end"
                  height={10}
                  tick={{ fontSize: 10 }}
                  interval={0}
                />
                <YAxis 
                  width={40}
                  domain={[0, 100]}
                  ticks={[0, 20, 40, 60, 80, 100]}
                  tickFormatter={(value) => `${value}%`}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip content={renderCustomTooltip} />
                <Bar 
                  dataKey="Susceptible" 
                  stackId="stack" 
                  fill={colors.Susceptible}
                />
                <Bar 
                  dataKey="Intermediate" 
                  stackId="stack" 
                  fill={colors.Intermediate}
                />
                <Bar 
                  dataKey="Resistant" 
                  stackId="stack" 
                  fill={colors.Resistant}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="mt-[0px] grid grid-cols-4 gap-4 mr-[0px] mb-[24px] ml-[0px]">
          {/* Total Antibiotics Card */}
          <Card className="p-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-gray-900">{summaryStats.totalAntibiotics}</div>
              <div className="text-sm text-gray-600">Antibiotics</div>
              <div className="text-xs text-gray-500 mt-1">with resistance data</div>
            </div>
          </Card>

          {/* Low Resistance Card */}
          <Card className="p-4 border-green-200 bg-green-50">
            <div className="text-center">
              <div className="text-2xl font-bold text-green-700">
                {summaryStats.lowResistance}
              </div>
              <div className="text-sm text-green-700">Low Resistance</div>
              <div className="text-xs text-green-600 mt-1">&lt;20% resistant</div>
            </div>
          </Card>

          {/* Moderate Resistance Card */}
          <Card className="p-4 border-yellow-200 bg-yellow-50">
            <div className="text-center">
              <div className="text-2xl font-bold text-yellow-700">
                {summaryStats.moderateResistance}
              </div>
              <div className="text-sm text-yellow-700">Moderate Resistance</div>
              <div className="text-xs text-yellow-600 mt-1">20-39% resistant</div>
            </div>
          </Card>

          {/* High Resistance Card */}
          <Card className="p-4 border-red-200 bg-red-50">
            <div className="text-center">
              <div className="text-2xl font-bold text-red-700">
                {summaryStats.highResistance}
              </div>
              <div className="text-sm text-red-700">High Resistance</div>
              <div className="text-xs text-red-600 mt-1">≥40% resistant</div>
            </div>
          </Card>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-gray-200 m-[0px]">
          <p className="text-xs text-gray-500">
            Antimicrobial resistance antibiotic profiles • S/I/R distribution analysis across {data.length} antibiotics
            {activeFilters.length > 0 && ` • Filtered view with ${activeFilters.length} active filter${activeFilters.length > 1 ? 's' : ''}`}
            {activeFilters.length === 0 && ` • Showing all antibiotics with available resistance data`}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}