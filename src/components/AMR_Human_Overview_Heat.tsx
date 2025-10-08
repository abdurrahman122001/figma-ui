import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { Download, ChevronDown, Check, Loader2, AlertCircle } from 'lucide-react';
import { cn } from './ui/utils';
import { projectId, publicAnonKey } from '../utils/supabase/info';

// Interface for heatmap data
interface HeatmapData {
  organisms: string[];
  antibiotics: string[];
  heatmapData: Record<string, Record<string, number>>;
  heatmapCounts: Record<string, Record<string, { resistant: number, total: number }>>;
  totalRecords: number;
  dataSource: string;
  tableName: string;
  timestamp: string;
  appliedFilters: Array<[string, string]>;
}

// Helper functions
const getResistanceAlertColor = (percentage: number): string => {
  if (percentage < 20) return '#16a34a'; // Green - Low risk
  if (percentage < 40) return '#eab308'; // Yellow - Moderate risk
  return '#dc2626'; // Red - High risk
};

const formatAntibioticName = (name: string): string => {
  return name
    .replace(/_/g, '-')
    .replace(/([A-Z])/g, ' $1')
    .trim()
    .split(/[\s-]+/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('-');
};

const formatOrganismName = (code: string): string => {
  // Map WHONET 3-letter codes to display names
  const organismMapping: { [key: string]: string } = {
    'eco': 'E. coli',
    'kpn': 'K. pneumoniae', 
    'pae': 'P. aeruginosa',
    'sau': 'S. aureus',
    'spn': 'S. pneumoniae',
    'efm': 'E. faecium',
    'efa': 'E. faecalis',
    'ab-': 'Acinetobacter spp.',
    'abu': 'A. baumannii',
    'sal': 'Salmonella spp.',
    'stv': 'S. typhi',
    'shi': 'Shigella spp.',
    'ent': 'Enterobacter spp.',
    'cfr': 'C. freundii',
    'ser': 'S. marcescens',
    'pro': 'Proteus spp.',
    'mor': 'M. morganii',
    'cit': 'Citrobacter spp.',
    'har': 'Hafnia spp.',
    'yer': 'Yersinia spp.',
    'ste': 'S. epidermidis',
    'sho': 'S. hominis',
    'sha': 'S. haemolyticus',
    'sco': 'CoNS',
    'str': 'Streptococcus spp.',
    'spg': 'S. pyogenes',
    'sag': 'S. agalactiae',
    'svi': 'S. viridans',
    'enc': 'Enterococcus spp.'
  };
  
  // If exact code match found
  if (organismMapping[code.toLowerCase()]) {
    return organismMapping[code.toLowerCase()];
  }
  
  // Handle Acinetobacter variations (ac-, ab-)
  if (code.toLowerCase().startsWith('ac') || code.toLowerCase().startsWith('ab')) {
    return 'Acinetobacter spp.';
  }
  
  // If no mapping found, return the original code
  return code;
};

export const AMR_Human_Overview_Heat = () => {
  const [filterType, setFilterType] = useState<string>('');
  const [filterValue, setFilterValue] = useState<string>('');
  const [typeOpen, setTypeOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Array<{type: string, value: string, label: string}>>([]);
  const [heatmapData, setHeatmapData] = useState<HeatmapData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterOptions, setFilterOptions] = useState<Record<string, Array<{value: string, label: string}>>>({});

  // AMR_HH-specific filter configurations
  const staticFilterConfigs = {
    riskLevel: {
      label: 'Risk Level',
      options: [
        { value: 'low', label: 'Low Risk (<20%)' },
        { value: 'moderate', label: 'Moderate Risk (20-39%)' },
        { value: 'high', label: 'High Risk (≥40%)' }
      ]
    }
  };

  // Fetch filter options from server
  const fetchFilterOptions = async (column: string) => {
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-2267887d/amr-filter-options?column=${column}`,
        {
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.options) {
          return data.options.map((option: string) => ({
            value: option, // Keep original case for database queries
            label: option
          }));
        }
      }
    } catch (error) {
      console.error(`Error fetching ${column} options:`, error);
    }
    return [];
  };

  // Load filter options on mount
  useEffect(() => {
    const loadFilterOptions = async () => {
      const amrColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'];
      const newFilterOptions: Record<string, Array<{value: string, label: string}>> = {};

      const columnLabels: Record<string, string> = {
        'SEX': 'Sex',
        'AGE_CAT': 'Age Category',
        'PAT_TYPE': 'Patient Type',
        'WARD': 'Ward',
        'INSTITUT': 'Institution',
        'DEPARTMENT': 'Department',
        'WARD_TYPE': 'Ward Type',
        'SPEC_TYPE': 'Specimen Type',
        'LOCAL_SPEC': 'Local Specimen',
        'YEAR_SPEC': 'Year Specimen Collected',
        'YEAR_REP': 'Year Reported'
      };

      for (const column of amrColumns) {
        const options = await fetchFilterOptions(column);
        if (options.length > 0) {
          newFilterOptions[column.toLowerCase()] = options;
        }
      }

      // Add static filters
      Object.entries(staticFilterConfigs).forEach(([key, config]) => {
        newFilterOptions[key] = config.options;
      });

      setFilterOptions(newFilterOptions);
    };

    loadFilterOptions();
  }, []);

  // Combined filter configurations
  const filterConfigs = useMemo(() => {
    const columnLabels: Record<string, string> = {
      'sex': 'Sex',
      'age_cat': 'Age Category',
      'pat_type': 'Patient Type',
      'ward': 'Ward',
      'institut': 'Institution',
      'department': 'Department',
      'ward_type': 'Ward Type',
      'spec_type': 'Specimen Type',
      'local_spec': 'Local Specimen',
      'year_spec': 'Year Specimen Collected',
      'riskLevel': 'Risk Level'
    };

    const configs: Record<string, { label: string; options: Array<{value: string, label: string}> }> = {};
    
    Object.entries(filterOptions).forEach(([key, options]) => {
      configs[key] = {
        label: columnLabels[key] || key,
        options
      };
    });

    return configs;
  }, [filterOptions]);

  // Fetch heatmap data from server
  const fetchHeatmapData = async () => {
    setLoading(true);
    setError(null);
    
    try {
      console.log('Fetching AMR heatmap data...');
      console.log('Active filters:', activeFilters);
      
      // Build query parameters from active filters
      const queryParams = new URLSearchParams();
      activeFilters.forEach(filter => {
        // Map filter types to AMR_HH column names
        const columnMapping: Record<string, string> = {
          'sex': 'SEX',
          'age_cat': 'AGE_CAT',
          'pat_type': 'PAT_TYPE',
          'ward': 'WARD',
          'institut': 'INSTITUT',
          'department': 'DEPARTMENT',
          'ward_type': 'WARD_TYPE',
          'spec_type': 'SPEC_TYPE',
          'local_spec': 'LOCAL_SPEC',
          'year_spec': 'YEAR_SPEC',
          'year_rep': 'YEAR_REP'
        };
        
        const columnName = columnMapping[filter.type];
        console.log(`Processing filter: type=${filter.type}, columnName=${columnName}, value=${filter.value}`);
        if (columnName && filter.type !== 'riskLevel') {
          // Use the filter value as-is since we now preserve original case
          const filterValue = String(filter.value).trim();
          if (filterValue && filterValue !== '') {
            console.log(`Adding query param: ${columnName} = ${filterValue}`);
            queryParams.append(columnName, filterValue);
          }
        }
      });
      
      const url = `https://${projectId}.supabase.co/functions/v1/make-server-2267887d/amr-heatmap${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
      console.log('Request URL:', url);
      console.log('Query params:', queryParams.toString());
      
      // Add timeout to prevent hanging requests
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000); // 25 second timeout
      
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${publicAnonKey}`,
          'Content-Type': 'application/json'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (response.ok) {
        const data = await response.json();
        console.log('Heatmap data received:', data);
        setHeatmapData(data);
      } else {
        const errorText = await response.text();
        console.error('Server error response:', errorText);
        throw new Error(`Server error: ${response.status} ${response.statusText}`);
      }
    } catch (error) {
      console.error('Error fetching heatmap data:', error);
      if (error.name === 'AbortError') {
        setError('Request timed out. The server may be experiencing high load.');
      } else {
        setError(error instanceof Error ? error.message : 'Failed to load heatmap data');
      }
    } finally {
      setLoading(false);
    }
  };

  // Load data on mount and when filters change
  useEffect(() => {
    fetchHeatmapData();
  }, [activeFilters]);

  // Filter helpers
  const filterHelpers = {
    addFilter: () => {
      if (filterType && filterValue) {
        const typeConfig = filterConfigs[filterType as keyof typeof filterConfigs];
        const valueOption = typeConfig?.options.find(opt => opt.value === filterValue);
        
        if (typeConfig && valueOption) {
          const newFilter = {
            type: filterType,
            value: filterValue,
            label: `${typeConfig.label}: ${valueOption.label}`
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

  // Get filter type options
  const getFilterTypeOptions = () => {
    return Object.entries(filterConfigs).map(([key, config]) => ({
      value: key,
      label: config.label
    }));
  };

  // Get filter value options for selected type
  const getFilterValueOptionsForType = (type: string) => {
    const config = filterConfigs[type as keyof typeof filterConfigs];
    return config?.options || [];
  };

  // Get organisms and antibiotics from real data
  const organisms = useMemo(() => {
    if (!heatmapData) return [];
    return heatmapData.organisms.sort();
  }, [heatmapData]);

  const antibiotics = useMemo(() => {
    if (!heatmapData) return [];
    return heatmapData.antibiotics.sort();
  }, [heatmapData]);

  // Process data for summary statistics
  const filteredData = useMemo(() => {
    if (!heatmapData) return [];
    
    const dataList: Array<{organism: string, antibiotic: string, percentage: number}> = [];
    
    organisms.forEach(organism => {
      antibiotics.forEach(antibiotic => {
        const percentage = heatmapData.heatmapData[organism]?.[antibiotic];
        if (percentage !== undefined && percentage !== -1) {
          dataList.push({ organism, antibiotic, percentage });
        }
      });
    });
    
    // Apply risk level filter if active
    const riskLevelFilter = activeFilters.find(f => f.type === 'riskLevel');
    if (riskLevelFilter) {
      return dataList.filter(item => {
        const percentage = item.percentage;
        if (riskLevelFilter.value === 'low') return percentage < 20;
        if (riskLevelFilter.value === 'moderate') return percentage >= 20 && percentage < 40;
        if (riskLevelFilter.value === 'high') return percentage >= 40;
        return true;
      });
    }
    
    return dataList;
  }, [heatmapData, organisms, antibiotics, activeFilters]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-medium">Pathogen-Antibiotic Resistance Heatmap for WHONET Priority Pathogens</CardTitle>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
            onClick={() => {
              console.log('Download heatmap data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Comprehensive resistance patterns across pathogen-antibiotic combinations • Visual overview of resistance surveillance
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
                      ? getFilterTypeOptions().find((option) => option.value === filterType)?.label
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
                        {getFilterTypeOptions().map((option, index) => (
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
            <span className="text-sm">High Resistance Risk (≥40%)</span>
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            <span className="ml-2 text-gray-600">Loading resistance data...</span>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="flex items-center justify-center py-12 bg-red-50 border border-red-200 rounded-lg">
            <AlertCircle className="h-6 w-6 text-red-500" />
            <span className="ml-2 text-red-700">Error loading data: {error}</span>
          </div>
        )}

        {/* Heatmap Container */}
        {!loading && !error && heatmapData && organisms.length > 0 && antibiotics.length > 0 && (
          <div className="border rounded-lg overflow-hidden">
            {/* Header row with organisms */}
            <div className="flex bg-gray-50 border-b">
              <div className="w-48 font-semibold text-sm border-r py-[0px] px-[12px] flex items-center text-[13px]">Antibiotic / Organism</div>
              <div className="flex flex-1">
                {organisms.map((organism, index) => {
                  // Organism code to name translation utility
                  const getOrganismName = (code) => {
                    const organismMap = {
                      'ac-': 'Acinetobacter spp.',
                      'eco': 'E. coli',
                      'kpn': 'K. pneumoniae',
                      'ngo': 'N. gonorrhoeae',
                      'sal': 'Salmonella spp.',
                      'shi': 'Shigella spp.',
                      'sau': 'S. aureus',
                      'spn': 'S. pneumoniae'
                    };
                    return organismMap[code?.toLowerCase()] || code;
                  };

                  return (
                    <div
                      key={organism}
                      className={`flex-1 h-16 flex items-center justify-center relative px-1 ${
                        index < organisms.length - 1 ? 'border-r' : ''
                      }`}
                    >
                      <span 
                        className="font-medium text-center leading-tight text-[13px] italic"
                        title={`${getOrganismName(organism)} (${organism})`}
                      >
                        {getOrganismName(organism)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Data rows */}
            {antibiotics.map((antibiotic, rowIndex) => (
              <div key={antibiotic} className={`flex ${rowIndex < antibiotics.length - 1 ? 'border-b' : ''}`}>
                <div className="w-48 p-3 text-sm font-medium border-r bg-gray-50 text-[13px]">
                  {antibiotic}
                </div>
                <div className="flex flex-1">
                  {organisms.map((organism, colIndex) => {
                    const percentage = heatmapData?.heatmapData?.[organism]?.[antibiotic];
                    const counts = heatmapData?.heatmapCounts?.[organism]?.[antibiotic];
                    const hasData = percentage !== undefined && percentage !== -1;
                    const backgroundColor = hasData ? getResistanceAlertColor(percentage) : '#f3f4f6';
                    const textColor = hasData && percentage >= 40 ? 'white' : 'black';
                    
                    // Create tooltip content
                    const getTooltipContent = () => {
                      // Organism code to name translation utility
                      const getOrganismName = (code) => {
                        const organismMap = {
                          'ac-': 'Acinetobacter spp.',
                          'eco': 'E. coli',
                          'kpn': 'K. pneumoniae',
                          'ngo': 'N. gonorrhoeae',
                          'sal': 'Salmonella spp.',
                          'shi': 'Shigella spp.',
                          'sau': 'S. aureus',
                          'spn': 'S. pneumoniae'
                        };
                        return organismMap[code?.toLowerCase()] || code;
                      };

                      const displayName = getOrganismName(organism);

                      if (hasData && counts) {
                        return (
                          <div className="text-sm">
                            <div className="font-medium mb-1"><span className="italic">{displayName}</span> vs {antibiotic}</div>
                            <div className="text-xs space-y-1">
                              <div>Resistance Rate: <span className="font-semibold">{percentage}%</span></div>
                              <div>Resistant Isolates: <span className="font-semibold">{counts.resistant}</span> out of <span className="font-semibold">{counts.total}</span></div>
                            </div>
                          </div>
                        );
                      } else if (counts) {
                        return (
                          <div className="text-sm">
                            <div className="font-medium mb-1"><span className="italic">{displayName}</span> vs {antibiotic}</div>
                            <div className="text-xs space-y-1">
                              <div>Insufficient data (N &lt; 10)</div>
                              <div>Available Isolates: <span className="font-semibold">{counts.total}</span></div>
                            </div>
                          </div>
                        );
                      } else {
                        return (
                          <div className="text-sm">
                            <div className="font-medium mb-1"><span className="italic">{displayName}</span> vs {antibiotic}</div>
                            <div className="text-xs">No data available</div>
                          </div>
                        );
                      }
                    };
                    
                    return (
                      <Tooltip key={`${antibiotic}-${organism}`}>
                        <TooltipTrigger asChild>
                          <div
                            className={`flex-1 h-10 flex items-center justify-center text-xs cursor-help ${
                              colIndex < organisms.length - 1 ? 'border-r' : ''
                            }`}
                            style={{ 
                              backgroundColor, 
                              color: textColor
                            }}
                          >
                            {hasData ? (
                              <span className="font-semibold">{percentage}%</span>
                            ) : (
                              <span className="text-gray-500">—</span>
                            )}
                          </div>
                        </TooltipTrigger>
                        <TooltipContent>
                          {getTooltipContent()}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Summary Statistics */}
        {!loading && !error && heatmapData && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-4">
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-blue-700">
                {filteredData.length > 0 
                  ? `${(filteredData.reduce((sum, d) => sum + d.percentage, 0) / filteredData.length).toFixed(1)}%`
                  : '0.0%'
                }
              </div>
              <div className="text-sm text-blue-600">Aggregate Resistance</div>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-red-700">
                {filteredData.filter(d => d.percentage >= 40).length}
              </div>
              <div className="text-sm text-red-600">High Risk (≥40%)</div>
            </div>
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-700">
                {filteredData.filter(d => d.percentage >= 20 && d.percentage < 40).length}
              </div>
              <div className="text-sm text-yellow-600">Moderate Risk (20-39%)</div>
            </div>
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="text-2xl font-bold text-green-700">
                {filteredData.filter(d => d.percentage < 20).length}
              </div>
              <div className="text-sm text-green-600">Low Risk (&lt;20%)</div>
            </div>
          </div>
        )}

        {/* Footer */}
        {!loading && !error && heatmapData && (
          <div className="pt-4 border-t border-gray-200 m-[0px]">
            <p className="text-xs text-gray-500">
              Pathogen-antibiotic resistance surveillance heatmap • Clinical isolate resistance patterns across drug-bug combinations
              {activeFilters.length > 0 && ` • Filtered view showing ${filteredData.length} combinations`}
              {activeFilters.length === 0 && ` • Showing all combinations from ${heatmapData.totalRecords} records`}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};