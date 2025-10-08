import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { ChevronDown, Check, Loader2, AlertCircle } from 'lucide-react';
import { cn } from './ui/utils';
import { projectId, publicAnonKey } from '../utils/supabase/info';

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

interface AMRAntibioticProfilesResponse {
  profiles: AntibioticProfile[];
  totalAntibiotics: number;
  dataSource: string;
  tableName: string;
  timestamp: string;
  filtersApplied: Record<string, string>;
}

export function AMR_Human_Amb_AllProfiles() {
  const [data, setData] = useState<AntibioticProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMessage, setLoadingMessage] = useState<string>('Connecting to server...');
  
  // Filter state management
  const [filterType, setFilterType] = useState<string>('');
  const [filterValue, setFilterValue] = useState<string>('');
  const [typeOpen, setTypeOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Array<{type: string, value: string, label: string}>>([]);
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
      'year_rep': 'Year Reported',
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

  // Fetch antibiotic profiles data
  const fetchAntibioticProfiles = async () => {
    try {
      setLoading(true);
      setError(null);
      setLoadingMessage('Connecting to server...');
      
      console.log('Fetching AMR antibiotic profiles data...');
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
      
      const url = `https://${projectId}.supabase.co/functions/v1/make-server-2267887d/amr-antibiotic-profiles${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
      console.log('Request URL:', url);
      console.log('Query params:', queryParams.toString());
      
      setLoadingMessage('Processing antibiotic data...');
      
      // Create an AbortController for request timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        console.warn('AMR antibiotic profiles request timeout after 25 seconds');
        controller.abort();
      }, 25000); // 25 second timeout
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${publicAnonKey}`,
          'Content-Type': 'application/json'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId); // Clear timeout since request completed
      setLoadingMessage('Processing response data...');
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const result: AMRAntibioticProfilesResponse = await response.json();
      console.log('AMR antibiotic profiles response:', result);
      
      if (result.error) {
        throw new Error(result.error);
      }
      
      // Sort antibiotics alphabetically by name for consistent organization
      const sortedProfiles = result.profiles.sort((a, b) => a.antibiotic.localeCompare(b.antibiotic));
      setData(sortedProfiles);
      
    } catch (error) {
      console.error('Error fetching AMR antibiotic profiles:', error);
      if (error.name === 'AbortError') {
        setError('Request timeout (25s) - Try applying filters to reduce data size');
      } else {
        setError(`Failed to load data: ${error.message}`);
      }
      setData([]);
    } finally {
      setLoading(false);
    }
  };

  // Load data on mount and when filters change
  useEffect(() => {
    fetchAntibioticProfiles();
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

  // Show loading state
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>AMR Antibiotic Profiles</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="w-full h-96 flex items-center justify-center">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900 mx-auto mb-2"></div>
              <p className="text-sm text-muted-foreground">{loadingMessage}</p>
              <p className="text-xs text-muted-foreground mt-1">Processing 35+ antibiotics across 25,212 isolates...</p>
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
          <CardTitle>AMR Antibiotic Profiles</CardTitle>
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
          <CardTitle>AMR Antibiotic Profiles</CardTitle>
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
        <CardTitle>Susceptibility Testing Profiles of Antimicrobials </CardTitle>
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
          
          {/* Legend */}

        </div>

        {/* Summary Cards */}
        <div className="mt-[0px] grid grid-cols-4 gap-4 mr-[0px] mb-[24px] ml-[0px]">
          {/* Total Antibiotics Card */}
          <Card className="p-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-gray-900">{data.length}</div>
              <div className="text-sm text-gray-600">Antibiotics</div>
              <div className="text-xs text-gray-500 mt-1">with resistance data</div>
            </div>
          </Card>

          {/* Low Resistance Card */}
          <Card className="p-4 border-green-200 bg-green-50">
            <div className="text-center">
              <div className="text-2xl font-bold text-green-700">
                {data.filter(profile => profile.resistant.percentage < 20).length}
              </div>
              <div className="text-sm text-green-700">Low Resistance</div>
              <div className="text-xs text-green-600 mt-1">&lt;20% resistant</div>
            </div>
          </Card>

          {/* Moderate Resistance Card */}
          <Card className="p-4 border-yellow-200 bg-yellow-50">
            <div className="text-center">
              <div className="text-2xl font-bold text-yellow-700">
                {data.filter(profile => profile.resistant.percentage >= 20 && profile.resistant.percentage < 40).length}
              </div>
              <div className="text-sm text-yellow-700">Moderate Resistance</div>
              <div className="text-xs text-yellow-600 mt-1">20-39% resistant</div>
            </div>
          </Card>

          {/* High Resistance Card */}
          <Card className="p-4 border-red-200 bg-red-50">
            <div className="text-center">
              <div className="text-2xl font-bold text-red-700">
                {data.filter(profile => profile.resistant.percentage >= 40).length}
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