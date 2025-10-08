import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Loader2, AlertCircle, ChevronDown, Check } from 'lucide-react';
import { cn } from './ui/utils';

interface SIRData {
  name: string;
  value: number;
  count: number;
  color: string;
}

interface SIRStats {
  susceptible: number;
  intermediate: number;
  resistant: number;
  total: number;
}

interface SpecimenStats {
  totalSpecimens: number;
}

interface OrganismOption {
  value: string;
  label: string;
  count: number;
}

interface AntibioticOption {
  value: string;
  label: string;
  count: number;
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

// Get organism display name
const getOrganismDisplayName = (code: string): string => {
  const organismMap: { [key: string]: string } = {
    'eco': 'E. coli',
    'kpn': 'K. pneumoniae',
    'pae': 'P. aeruginosa',
    'sau': 'S. aureus',
    'efa': 'E. faecalis',
    'efm': 'E. faecium',
    'ac-': 'A. baumannii',
    'spp': 'S. pneumoniae',
    'sth': 'S. Typhi',
    'cdf': 'C. difficile',
    'kox': 'K. oxytoca',
    'ecl': 'E. cloacae',
    'ci-': 'Citrobacter spp.',
    'cdi': 'C. difficile',
    'xxx': 'Unspecified'
  };
  return organismMap[code] || code.toUpperCase();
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

// Standardized filter options
const filterTypeOptions = [
  { value: 'SEX', label: 'Sex' },
  { value: 'PATIENT_TYPE', label: 'Patient Type' },
  { value: 'WARD_TYPE', label: 'Ward Type' },
  { value: 'SPECIMEN_TYPE', label: 'Specimen Type' }
];

export function AMR_SIR_ProfileChart() {
  const [data, setData] = useState<SIRData[]>([]);
  const [stats, setStats] = useState<SIRStats | null>(null);
  const [specimenStats, setSpecimenStats] = useState<SpecimenStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Selection state
  const [selectedOrganism, setSelectedOrganism] = useState<string>('eco');
  const [selectedAntibiotic, setSelectedAntibiotic] = useState<string>('AMP ND10');
  
  // Dropdown state
  const [organismOpen, setOrganismOpen] = useState(false);
  const [antibioticOpen, setAntibioticOpen] = useState(false);
  
  // Options state
  const [availableOrganisms, setAvailableOrganisms] = useState<OrganismOption[]>([]);
  const [availableAntibiotics, setAvailableAntibiotics] = useState<AntibioticOption[]>([]);
  const [loadingOrganisms, setLoadingOrganisms] = useState(true);
  const [loadingAntibiotics, setLoadingAntibiotics] = useState(false);

  // Filter state
  const [filterType, setFilterType] = useState<string>('');
  const [filterValue, setFilterValue] = useState<string>('');
  const [filterTypeOpen, setFilterTypeOpen] = useState(false);
  const [filterValueOpen, setFilterValueOpen] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Filter[]>([]);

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

  // Fetch AMR data and calculate available organisms and antibiotics
  const fetchAMRData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      console.log('Fetching AMR data for S/I/R calculations...');
      
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview');
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const amrData: AMRData = await response.json();
      console.log('AMR data received for S/I/R calculations:', amrData);
      
      if (!amrData.success || !amrData.data || !amrData.data.rows) {
        throw new Error('Invalid data format from API');
      }

      const rows = amrData.data.rows;
      
      // Calculate available organisms
      const organismCounts: { [key: string]: number } = {};
      rows.forEach(row => {
        const organism = row.ORGANISM;
        if (organism && organism !== 'xxx' && organism !== '') {
          organismCounts[organism] = (organismCounts[organism] || 0) + 1;
        }
      });
      
      const organisms: OrganismOption[] = Object.entries(organismCounts)
        .map(([code, count]) => ({
          value: code,
          label: getOrganismDisplayName(code),
          count: count
        }))
        .sort((a, b) => b.count - a.count);
      
      setAvailableOrganisms(organisms);
      
      // Calculate available antibiotics for the selected organism
      if (selectedOrganism) {
        calculateAvailableAntibiotics(rows, selectedOrganism);
      }
      
      // Calculate specimen stats
      calculateSpecimenStats(rows);
      
      // Calculate S/I/R data if both organism and antibiotic are selected
      if (selectedOrganism && selectedAntibiotic) {
        calculateSIRData(rows, selectedOrganism, selectedAntibiotic);
      }
      
    } catch (err) {
      console.error('Error fetching AMR data:', err);
      setError(err instanceof Error ? err.message : 'Failed to load AMR data');
      
      // Fallback mock data
      setAvailableOrganisms([
        { value: 'eco', label: 'E. coli', count: 1500 },
        { value: 'kpn', label: 'K. pneumoniae', count: 800 },
        { value: 'sau', label: 'S. aureus', count: 600 },
        { value: 'pae', label: 'P. aeruginosa', count: 400 }
      ]);
      
      setAvailableAntibiotics([
        { value: 'AMP ND10', label: 'Ampicillin', count: 1200 },
        { value: 'CTX ND30', label: 'Cefotaxime', count: 1100 },
        { value: 'CIP ND5', label: 'Ciprofloxacin', count: 1000 },
        { value: 'GEN ND10', label: 'Gentamicin', count: 900 }
      ]);
      
      // Mock S/I/R data
      setData([
        { name: 'Susceptible', value: 45.2, count: 542, color: '#16a34a' },
        { name: 'Intermediate', value: 18.7, count: 224, color: '#eab308' },
        { name: 'Resistant', value: 36.1, count: 433, color: '#dc2626' }
      ]);
      
      setStats({
        susceptible: 542,
        intermediate: 224,
        resistant: 433,
        total: 1200
      });
      
      setSpecimenStats({ totalSpecimens: 1500 });
    } finally {
      setLoading(false);
      setLoadingOrganisms(false);
    }
  };

  // Calculate available antibiotics for an organism
  const calculateAvailableAntibiotics = (rows: any[], organismCode: string) => {
    const organismRows = rows.filter(row => row.ORGANISM === organismCode);
    
    const antibioticCounts: { [key: string]: number } = {};
    
    // Common antibiotics to check
    const commonAntibiotics = [
      'AMP ND10', 'CTX ND30', 'CIP ND5', 'GEN ND10', 
      'CAZ ND30', 'IPM ND10', 'MEM ND10', 'VAN ND30',
      'ERY ND15', 'TCY ND30', 'OXA ND1', 'SXT ND1 2',
      'AMC ND20', 'FOX ND30'
    ];
    
    commonAntibiotics.forEach(antibiotic => {
      const testedCount = organismRows.filter(row => 
        row[antibiotic] !== undefined && 
        row[antibiotic] !== '' && 
        row[antibiotic] !== null
      ).length;
      
      if (testedCount > 0) {
        antibioticCounts[antibiotic] = testedCount;
      }
    });
    
    const antibiotics: AntibioticOption[] = Object.entries(antibioticCounts)
      .map(([code, count]) => ({
        value: code,
        label: getAntibioticDisplayName(code),
        count: count
      }))
      .sort((a, b) => b.count - a.count);
    
    setAvailableAntibiotics(antibiotics);
  };

  // Calculate specimen statistics
  const calculateSpecimenStats = (rows: any[]) => {
    let filteredRows = rows;

    // Apply active filters
    if (activeFilters.length > 0) {
      filteredRows = filteredRows.filter(row => {
        return activeFilters.every(filter => {
          const rowValue = row[filter.type];
          return rowValue?.toString() === filter.value;
        });
      });
    }

    // Count specimens for selected organism
    if (selectedOrganism) {
      const organismSpecimens = filteredRows.filter(row => row.ORGANISM === selectedOrganism).length;
      setSpecimenStats({ totalSpecimens: organismSpecimens });
    } else {
      setSpecimenStats({ totalSpecimens: filteredRows.length });
    }
  };

  // Calculate S/I/R data
  const calculateSIRData = (rows: any[], organismCode: string, antibioticCode: string) => {
    let filteredRows = rows;

    // Apply active filters
    if (activeFilters.length > 0) {
      filteredRows = filteredRows.filter(row => {
        return activeFilters.every(filter => {
          const rowValue = row[filter.type];
          return rowValue?.toString() === filter.value;
        });
      });
    }

    const organismRows = filteredRows.filter(row => row.ORGANISM === organismCode);
    
    let susceptible = 0;
    let intermediate = 0;
    let resistant = 0;
    let totalTested = 0;

    organismRows.forEach(row => {
      const zoneDiameter = row[antibioticCode];
      
      // Only count if antibiotic test was performed
      if (zoneDiameter !== undefined && zoneDiameter !== '' && zoneDiameter !== null) {
        totalTested++;
        
        if (isResistant(zoneDiameter, antibioticCode)) {
          resistant++;
        } else if (isIntermediate(zoneDiameter, antibioticCode)) {
          intermediate++;
        } else {
          susceptible++;
        }
      }
    });

    if (totalTested > 0) {
      const susceptiblePct = (susceptible / totalTested) * 100;
      const intermediatePct = (intermediate / totalTested) * 100;
      const resistantPct = (resistant / totalTested) * 100;
      
      const chartData: SIRData[] = [
        {
          name: 'Susceptible',
          value: parseFloat(susceptiblePct.toFixed(1)),
          count: susceptible,
          color: '#16a34a' // Green
        },
        {
          name: 'Intermediate', 
          value: parseFloat(intermediatePct.toFixed(1)),
          count: intermediate,
          color: '#eab308' // Yellow
        },
        {
          name: 'Resistant',
          value: parseFloat(resistantPct.toFixed(1)),
          count: resistant,
          color: '#dc2626' // Red
        }
      ].filter(item => item.count > 0); // Only include categories with data
      
      setData(chartData);
      setStats({
        susceptible,
        intermediate,
        resistant,
        total: totalTested
      });
      
      console.log('Calculated S/I/R data:', {
        organism: organismCode,
        antibiotic: antibioticCode,
        susceptible,
        intermediate,
        resistant,
        totalTested,
        chartData
      });
    } else {
      setData([]);
      setStats(null);
      setError(`No valid S/I/R data found for ${getOrganismDisplayName(organismCode)} vs ${getAntibioticDisplayName(antibioticCode)}`);
    }
  };

  // Fetch data on component mount
  useEffect(() => {
    fetchAMRData();
  }, []);

  // Recalculate when selections change
  useEffect(() => {
    if (selectedOrganism) {
      setLoadingAntibiotics(true);
      fetchAMRData();
    }
  }, [selectedOrganism, selectedAntibiotic, activeFilters]);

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
  const getFilterValueOptionsForType = (type: string) => {
    return filterValueOptions[type] || [];
  };

  if (loading && loadingOrganisms) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Antimicrobial Susceptibility Testing Profiles</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            <span className="ml-2 text-gray-600">Loading AMR data...</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error && !selectedOrganism) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Antimicrobial Susceptibility Testing Profiles</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-12 bg-red-50 border border-red-200 rounded-lg">
            <AlertCircle className="h-6 w-6 text-red-500" />
            <span className="ml-2 text-red-700">Error: {error}</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-medium">
          Antimicrobial Susceptibility Testing Profiles
        </CardTitle>
        <p className="text-sm text-gray-600 m-0">
          Antimicrobial susceptibility distribution by organism-antibiotic pair
        </p>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Integrated Selection and Filter Controls */}
        <div className="space-y-4 p-4 bg-gray-50 rounded-lg border">
          {/* Top Row: Organism and Antibiotic Selection */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Organism Selection */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-900">Organism</label>
              <Popover open={organismOpen} onOpenChange={setOrganismOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={organismOpen}
                    className="w-full justify-between"
                    disabled={loadingOrganisms}
                  >
                    {loadingOrganisms ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Loading organisms...
                      </>
                    ) : (
                      <>
                        {selectedOrganism
                          ? availableOrganisms.find(org => org.value === selectedOrganism)?.label
                          : "Select organism..."}
                        <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search organisms..." />
                    <CommandList>
                      <CommandEmpty>No organism found.</CommandEmpty>
                      <CommandGroup>
                        {availableOrganisms.map((organism) => (
                          <CommandItem
                            key={organism.value}
                            value={organism.value}
                            onSelect={(currentValue) => {
                              setSelectedOrganism(currentValue === selectedOrganism ? "" : currentValue);
                              setSelectedAntibiotic(""); // Reset antibiotic when organism changes
                              setOrganismOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                selectedOrganism === organism.value ? "opacity-100" : "opacity-0"
                              )}
                            />
                            <div className="flex justify-between items-center w-full">
                              <span>{organism.label}</span>
                              <span className="text-xs text-gray-500 ml-2">
                                ({organism.count} isolates)
                              </span>
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {/* Specimen Count Display */}
              {selectedOrganism && !loadingOrganisms && specimenStats && (
                <div className="text-xs text-blue-600 mt-1">
                  {specimenStats.totalSpecimens} total specimens available{activeFilters.length > 0 ? ' (filtered)' : ''}
                </div>
              )}
            </div>

            {/* Antibiotic Selection */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-900">Antibiotic</label>
              <Popover open={antibioticOpen} onOpenChange={setAntibioticOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={antibioticOpen}
                    className="w-full justify-between"
                    disabled={!selectedOrganism || loadingAntibiotics}
                  >
                    {loadingAntibiotics ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Loading antibiotics...
                      </>
                    ) : (
                      <>
                        {selectedAntibiotic || 
                          (!selectedOrganism ? "Select organism first..." : 
                           availableAntibiotics.length === 0 ? "No valid antibiotics" : 
                           "Select antibiotic...")}
                        <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search antibiotics..." />
                    <CommandList>
                      <CommandEmpty>No antibiotic found.</CommandEmpty>
                      <CommandGroup>
                        {availableAntibiotics.map((antibiotic) => (
                          <CommandItem
                            key={antibiotic.value}
                            value={antibiotic.value}
                            onSelect={(currentValue) => {
                              setSelectedAntibiotic(currentValue === selectedAntibiotic ? "" : currentValue);
                              setAntibioticOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                selectedAntibiotic === antibiotic.value ? "opacity-100" : "opacity-0"
                              )}
                            />
                            <div className="flex justify-between items-center w-full">
                              <span>{antibiotic.label}</span>
                              <span className="text-xs text-gray-500 ml-2">
                                ({antibiotic.count} valid results)
                              </span>
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {/* Show info about available antibiotics */}
              {selectedOrganism && !loadingAntibiotics && (
                <div className="text-xs text-gray-600 mt-1">
                  {availableAntibiotics.length > 0 ? (
                    <div>
                      {availableAntibiotics.length} antibiotic{availableAntibiotics.length !== 1 ? 's' : ''} 
                      {' '}available for {availableOrganisms.find(org => org.value === selectedOrganism)?.label}
                    </div>
                  ) : (
                    <div className="text-yellow-600">
                      No antibiotics with valid S/I/R data for {availableOrganisms.find(org => org.value === selectedOrganism)?.label}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Row: Filter Controls */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-gray-300">
            {/* Filter Type */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-blue-900">Optional Filter Type</label>
              <Popover open={filterTypeOpen} onOpenChange={setFilterTypeOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={filterTypeOpen}
                    className="w-full justify-between text-sm h-9"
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
                              setFilterTypeOpen(false);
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
            <div className="space-y-2">
              <label className="text-sm font-medium text-blue-900">Filter Value</label>
              <Popover open={filterValueOpen} onOpenChange={setFilterValueOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={filterValueOpen}
                    disabled={!filterType}
                    className="w-full justify-between text-sm h-9"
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
                              setFilterValueOpen(false);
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
            <div className="space-y-2">
              <label className="text-sm font-medium text-blue-900">Action</label>
              <Button
                onClick={filterHelpers.addFilter}
                disabled={!filterType || !filterValue}
                size="sm"
                className="w-full h-9"
              >
                Add Filter
              </Button>
            </div>
          </div>

          {/* Active Filters Display */}
          {activeFilters.length > 0 && (
            <div className="pt-4 border-t border-gray-300">
              <div className="space-y-2">
                <span className="text-sm font-medium text-blue-900">Active Filters:</span>
                <div className="flex flex-wrap gap-2">
                  {activeFilters.map((filter, index) => (
                    <div
                      key={`${filter.type}-${filter.value}-${index}`}
                      className="flex items-center bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm"
                    >
                      <span>{filter.label}</span>
                      <button
                        onClick={() => filterHelpers.removeFilter(index)}
                        className="text-blue-600 hover:text-blue-800 ml-2 font-bold"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={filterHelpers.clearAllFilters}
                  className="text-blue-600 hover:text-blue-800 h-6 text-xs"
                >
                  Clear All Filters
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Selection Required State */}
        {!loading && !error && (!selectedOrganism || !selectedAntibiotic) && (
          <div className="flex items-center justify-center py-12 bg-blue-50 border border-blue-200 rounded-lg">
            <span className="text-blue-700">Please select both an organism and antibiotic to view S/I/R distribution</span>
          </div>
        )}

        {/* Error State for S/I/R Data */}
        {!loading && error && selectedOrganism && selectedAntibiotic && (
          <div className="flex items-center justify-center py-12 bg-red-50 border border-red-200 rounded-lg">
            <AlertCircle className="h-6 w-6 text-red-500 mr-2" />
            <span className="text-red-700">{error}</span>
          </div>
        )}

        {/* Chart and Filters Layout */}
        {!loading && !error && selectedOrganism && selectedAntibiotic && data.length > 0 && (
          <div className="space-y-4">
            {/* Chart Area - Full Width */}
            <div className="flex justify-center">
              <ResponsiveContainer width="100%" height={400}>
                <PieChart>
                  <Pie
                    data={data}
                    cx="50%"
                    cy="50%"
                    innerRadius={100}
                    outerRadius={180}
                    paddingAngle={0}
                    dataKey="value"
                  >
                    {data.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <text x="50%" y="45%" textAnchor="middle" dominantBaseline="middle" className="text-sm font-medium fill-gray-700">
                    {availableOrganisms.find(org => org.value === selectedOrganism)?.label || selectedOrganism}
                  </text>
                  <text x="50%" y="48%" textAnchor="middle" dominantBaseline="middle" className="text-sm fill-gray-500" fontStyle="italic">
                    ({selectedOrganism})
                  </text>
                  <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle" className="text-sm font-medium fill-gray-700">
                    vs
                  </text>
                  <text x="50%" y="55%" textAnchor="middle" dominantBaseline="middle" className="text-sm font-medium fill-gray-700">
                    {getAntibioticDisplayName(selectedAntibiotic)}
                  </text>
                  <Tooltip
                    formatter={(value: number, name: string, props: any) => [
                      `${value}%`,
                      name
                    ]}
                    labelFormatter={(label: string) => `${label} Response`}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Specimen-only Summary (when organism selected but no antibiotic) */}
        {!loading && !error && selectedOrganism && !selectedAntibiotic && specimenStats && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
            <div className="text-center">
              <div className="text-3xl font-bold text-blue-700 mb-2">
                {specimenStats.totalSpecimens}
              </div>
              <div className="text-lg text-blue-600 mb-1">
                Total Specimens Available
              </div>
              <div className="text-sm text-blue-500">
                {availableOrganisms.find(org => org.value === selectedOrganism)?.label} isolates{activeFilters.length > 0 ? ' (filtered)' : ''}
              </div>
              {activeFilters.length > 0 && (
                <div className="text-xs text-blue-400 mt-2">
                  {activeFilters.length} filter{activeFilters.length !== 1 ? 's' : ''} applied
                </div>
              )}
            </div>
          </div>
        )}

        {/* Summary Statistics */}
        {!loading && !error && selectedOrganism && selectedAntibiotic && stats && specimenStats && (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 pt-4 border-t">
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-green-700">
                {((stats.susceptible / stats.total) * 100).toFixed(1)}%
              </div>
              <div className="text-sm text-green-600">Susceptible</div>
              <div className="text-xs text-green-500">{stats.susceptible} isolates</div>
            </div>
            
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-700">
                {((stats.intermediate / stats.total) * 100).toFixed(1)}%
              </div>
              <div className="text-sm text-yellow-600">Intermediate</div>
              <div className="text-xs text-yellow-500">{stats.intermediate} isolates</div>
            </div>
            
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-red-700">
                {((stats.resistant / stats.total) * 100).toFixed(1)}%
              </div>
              <div className="text-sm text-red-600">Resistant</div>
              <div className="text-xs text-red-500">{stats.resistant} isolates</div>
            </div>
            
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-gray-700">
                {stats.total}
              </div>
              <div className="text-sm text-gray-600">Total Tested</div>
              <div className="text-xs text-gray-500">Valid results only</div>
            </div>
            
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-blue-700">
                {specimenStats.totalSpecimens}
              </div>
              <div className="text-sm text-blue-600">Total Specimens</div>
              <div className="text-xs text-blue-500">All organism isolates{activeFilters.length > 0 ? ' (filtered)' : ''}</div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}