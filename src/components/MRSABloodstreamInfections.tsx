import React, { useState, useEffect } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { AlertTriangle, Download } from 'lucide-react';
import { Tooltip as TooltipComponent, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { SearchableSelect } from './SearchableSelect';

interface Filter {
  type: string;
  value: string;
  label: string;
}

interface FilterValueOption {
  value: string;
  label: string;
}

interface BloodstreamInfectionData {
  resistant: number;
  total: number;
}

interface ApiResponse {
  success: boolean;
  data?: {
    nodeId: string;
    nodeName: string;
    totalRows: number;
    columns: string[];
    rows: Record<string, any>[];
  };
}

export function MRSABloodstreamInfections() {
  // MRSA filter state management
  const [filterType, setFilterType] = useState<string>('');
  const [filterValue, setFilterValue] = useState<string>('');
  const [activeFilters, setActiveFilters] = useState<Filter[]>([]);

  // Chart data state
  const [data, setData] = useState<BloodstreamInfectionData>({ resistant: 45, total: 280 }); // Default mock data
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [availableColumns, setAvailableColumns] = useState<string[]>([]);

  // Dynamic filter value management
  const [filterValueCache, setFilterValueCache] = useState<Record<string, FilterValueOption[]>>({});
  const [loadingFilterValues, setLoadingFilterValues] = useState<Record<string, boolean>>({});
  const [filterValueErrors, setFilterValueErrors] = useState<Record<string, string>>({});

  // Fetch available columns from the API WITH FALLBACK
  const fetchAvailableColumns = async (): Promise<string[]> => {
    try {
      console.log('Fetching available columns from API...');
      
      // Add timeout to avoid hanging requests
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: ApiResponse = await response.json();
      console.log('API response received:', data);
      
      if (data.success && data.data?.columns) {
        return data.data.columns;
      } else {
        throw new Error('Invalid API response structure');
      }
    } catch (error) {
      console.error('Error fetching available columns:', error);
      
      // RETURN DEFAULT COLUMNS LIKE THE HEATMAP DOES
      return [
        'ROW IDX', 'ORIGIN', 'COUNTRY A', 'LABORATORY', 'SURV PROG', 'DATA YEAR', 'DATA_REP',
        'PATIENT ID', 'FIRST NAME', 'LAST NAME', 'SEX', 'AGE', 'DATE OF BIRTH', 'DATE OF ADMISSION',
        'WARD', 'INSTITUTION', 'DEPARTMENT', 'WARD TYPE', 'PATIENT TYPE', 'SPECIMEN NUM',
        'SPECIMEN DATE', 'SPECIMEN TYPE', 'SPECIMEN CODE', 'SPECIMEN REAS', 'ISOL NUM',
        'ORGANISM', 'ORG TYPE', 'SEROTYPE', 'SPECIES', 'BETA LACT', 'CARBAPENEM', 'ESBL',
        'INDUC CLI', 'MRSA', 'CITY', 'STATE', 'COUNTY', 'ANIM TYPE', 'FOOD', 'FOOD TYPE',
        'MARKET CAT', 'BRAND', 'PEN ND10', 'ERY ND15', 'TCY ND30', 'CHL ND30', 'NIT ND300',
        'SSS ND200', 'TOB ND10', 'CLI ND2', 'AMP ND10', 'AMK ND30', 'OXA ND1', 'GEN ND10',
        'VAN ND30', 'SXT ND1 2', 'FOX ND30', 'OFX ND5', 'CTX ND30', 'CAZ ND30', 'IPM ND10',
        'AMC ND20', 'TCC ND75', 'CXM ND30', 'CIP ND5', 'NOR ND10', 'ATM ND30', 'RIF ND5',
        'DOX ND30', 'MNO ND30', 'TEC ND30', 'FEP ND30', 'CTC ND30', 'CCV ND30', 'TIO ND30',
        'CRO ND30', 'MEM ND10', 'NAL ND30', 'TZP ND100', 'GEH ND120', 'PEN NM', 'CTX NM',
        'VAN NM', 'PEN NE', 'CTX NE', 'VAN NE', 'CRO NM', 'CIP NM', 'COL NM', 'ERY NM',
        'GEN NM', 'NAL NM', 'TCY NM', 'COMMENT'
      ];
    }
  };

  // Generate filter type options based on available columns
  const generateFilterTypeOptions = (columns: string[]): FilterValueOption[] => {
    const filterableColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'YEAR_SPEC', 'YEAR_REP', 'COUNTY', 'DISTRICT'
    ];
    
    return filterableColumns
      .filter(column => columns.includes(column))
      .map(column => ({
        value: column.toLowerCase(),
        label: column.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
      }));
  };

  // Generate sample filter values for fallback (IMPORTANT - LIKE HEATMAP)
  const generateSampleFilterValues = (columnName: string): FilterValueOption[] => {
    const sampleData: Record<string, string[]> = {
      sex: ['Male', 'Female'],
      age_cat: ['Child', 'Adult', 'Senior', 'Newborn'],
      pat_type: ['Inpatient', 'Outpatient', 'Emergency', 'ICU'],
      ward: ['Medical Ward', 'Surgical Ward', 'ICU', 'Emergency', 'Pediatrics'],
      institut: ['General Hospital', 'Teaching Hospital', 'Private Clinic', 'Community Health Center'],
      department: ['Medicine', 'Surgery', 'Pediatrics', 'Obstetrics', 'Emergency'],
      ward_type: ['Medical', 'Surgical', 'ICU', 'Emergency', 'Outpatient'],
      spec_type: ['Blood', 'Urine', 'Wound', 'Sputum', 'CSF', 'Stool'],
      year_spec: ['2023', '2024', '2025'],
      year_rep: ['2023', '2024', '2025'],
      county: ['County A', 'County B', 'County C'],
      district: ['District 1', 'District 2', 'District 3']
    };

    const values = sampleData[columnName] || ['Sample Value 1', 'Sample Value 2', 'Sample Value 3'];
    return values.map(value => ({ value, label: value }));
  };

  // Fetch filter values from the API data WITH PROPER FALLBACK
  const fetchFilterValues = async (columnName: string) => {
    // Return cached values if available
    if (filterValueCache[columnName]) {
      return filterValueCache[columnName];
    }

    try {
      setLoadingFilterValues(prev => ({ ...prev, [columnName]: true }));
      setFilterValueErrors(prev => ({ ...prev, [columnName]: '' }));

      console.log(`Fetching unique values for column: ${columnName}`);
      
      // Add timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      
      // Fetch data from the API
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: ApiResponse = await response.json();
      
      if (!data.success || !data.data?.rows) {
        throw new Error('Invalid API response structure');
      }

      // Generate filter values from the data
      const uniqueValues = new Set();
      const options: FilterValueOption[] = [];

      data.data.rows.forEach(row => {
        const value = row[columnName.toUpperCase()];
        if (value !== undefined && value !== null && value !== '') {
          uniqueValues.add(value);
        }
      });

      // Convert to array and sort
      const sortedValues = Array.from(uniqueValues).sort((a: any, b: any) => {
        if (typeof a === 'string' && typeof b === 'string') {
          return a.localeCompare(b);
        }
        return String(a).localeCompare(String(b));
      });

      // Create options
      sortedValues.forEach(value => {
        options.push({
          value: String(value),
          label: String(value)
        });
      });

      // Cache the results
      setFilterValueCache(prev => ({ ...prev, [columnName]: options }));
      
      return options;
    } catch (err) {
      console.error(`Error fetching filter values for ${columnName}:`, err);
      const errorMessage = 'Using sample filter data';
      setFilterValueErrors(prev => ({ ...prev, [columnName]: errorMessage }));
      
      // RETURN SAMPLE DATA AS FALLBACK - LIKE THE HEATMAP DOES
      const sampleOptions = generateSampleFilterValues(columnName);
      setFilterValueCache(prev => ({ ...prev, [columnName]: sampleOptions }));
      return sampleOptions;
    } finally {
      setLoadingFilterValues(prev => ({ ...prev, [columnName]: false }));
    }
  };

  const getFilterValueOptions = (type: string) => {
    return filterValueCache[type] || [];
  };

  // Generate comprehensive mock data for fallback
  const generateMockData = (): BloodstreamInfectionData => {
    return {
      resistant: 45,
      total: 280
    };
  };

  // Fetch and process MRSA data WITH PROPER FALLBACK
  const fetchBloodstreamData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      console.log('Fetching MRSA bloodstream infection data from API...');
      
      // Add timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      
      // Fetch data from the API
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result: ApiResponse = await response.json();
      
      if (!result.success || !result.data?.rows) {
        throw new Error('Invalid API response structure');
      }

      // Process the real data
      const filteredData = result.data.rows.filter(row => 
        row.ORGANISM?.toLowerCase() === 'sau' && 
        (row.SPEC_TYPE?.toLowerCase() === 'blood' || row.SPECIMEN_CODE?.toLowerCase() === 'blood')
      );
      
      const mrsaCases = filteredData.filter(row => 
        row.MRSA === 'TRUE' || row.OXA <= 13
      ).length;

      const processedData: BloodstreamInfectionData = {
        resistant: mrsaCases,
        total: filteredData.length
      };
      
      setData(processedData);

    } catch (err) {
      console.error('Error processing MRSA bloodstream infection data:', err);
      
      // USE MOCK DATA AS FALLBACK - LIKE THE HEATMAP DOES
      const mockData = generateMockData();
      setData(mockData);
      
      // Set informative error message
      if (err.name === 'AbortError') {
        setError('Request timeout. Using sample MRSA data.');
      } else if (err instanceof TypeError) {
        setError('Network error. Using sample MRSA data.');
      } else {
        setError('Using sample MRSA data. Please check your connection for live data.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Load available columns and initial data on component mount
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        const columns = await fetchAvailableColumns();
        setAvailableColumns(columns);
        
        // Pre-load common filter values
        const commonFilters = ['sex', 'age_cat', 'pat_type', 'ward', 'spec_type'];
        commonFilters.forEach(filter => {
          if (!filterValueCache[filter]) {
            fetchFilterValues(filter);
          }
        });
        
        // Load initial MRSA data
        await fetchBloodstreamData();
        
      } catch (error) {
        console.error('Error loading initial data:', error);
        // STILL SET MOCK DATA EVEN IF INITIAL LOAD FAILS
        setData(generateMockData());
        setLoading(false);
      }
    };

    loadInitialData();
  }, []);

  // Rest of your component remains the same...
  // [Keep all your existing filter helpers, calculateResistanceRate, getAlertLevel, etc.]

  // Filter helpers
  const filterHelpers = {
    addFilter: () => {
      if (filterType && filterValue) {
        const filterTypeOptions = generateFilterTypeOptions(availableColumns);
        const typeOption = filterTypeOptions.find(opt => opt.value === filterType);
        const valueOption = getFilterValueOptions(filterType).find(opt => opt.value === filterValue);
        
        if (typeOption && valueOption) {
          const newFilter: Filter = {
            type: filterType,
            value: filterValue,
            label: `${typeOption.label}: ${valueOption.label}`
          };
          
          const isDuplicate = activeFilters.some(
            filter => filter.type === newFilter.type && filter.value === newFilter.value
          );
          
          if (!isDuplicate) {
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

  // Calculate metrics
  const calculateResistanceRate = () => {
    if (data.total === 0) return 0;
    return Math.round((data.resistant / data.total) * 100);
  };

  const getAlertLevel = (rate: number) => {
    if (rate < 20) return 'low';
    if (rate < 40) return 'medium';
    return 'high';
  };

  const getAlertColor = (level: string) => {
    switch (level) {
      case 'low': return '#22c55e';
      case 'medium': return '#eab308';
      case 'high': return '#ef4444';
      default: return '#6b7280';
    }
  };

  const resistanceRate = calculateResistanceRate();
  const alertLevel = getAlertLevel(resistanceRate);
  const alertColor = getAlertColor(alertLevel);

  const chartData = [
    { name: 'Resistant', value: data.resistant, color: alertColor },
    { name: 'Susceptible', value: data.total - data.resistant, color: '#e5e7eb' }
  ];

  // Generate filter type options based on available columns
  const filterTypeOptions = generateFilterTypeOptions(availableColumns);

  return (
    <Card className="mx-[0px] my-[24px]">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-medium">MRSA Bloodstream Infections</CardTitle>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
            onClick={() => {
              console.log('Download MRSA BSI chart data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Proportion of patients with bloodstream infections due to methicillin-resistant S. aureus • Hospital-acquired infection surveillance
        </p>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Filter Controls */}
        <div className="mt-[0px] bg-gray-50 rounded-lg p-4 border mr-[0px] mb-[24px] ml-[0px]">
          <div className="flex items-center gap-4">
            <div className="flex-shrink-0">
              <TooltipComponent>
                <TooltipTrigger asChild>
                  <h3 className="font-semibold text-gray-900 text-sm cursor-help">Filter MRSA BSI Data:</h3>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Dynamic filters from AMR database columns for MRSA bloodstream infections</p>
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
                disabled={!filterType || loadingFilterValues[filterType]}
                placeholder={
                  !filterType ? "Select type first" :
                  loadingFilterValues[filterType] ? "Loading values..." :
                  filterValueErrors[filterType] ? "Error loading values" :
                  "Search value..."
                }
                className="w-full text-sm"
              />
            </div>

            {/* Add Filter Button */}
            <button
              onClick={filterHelpers.addFilter}
              disabled={!filterType || !filterValue || loadingFilterValues[filterType] || filterValueErrors[filterType]}
              className="px-4 py-2 bg-blue-600 text-white rounded text-sm font-medium disabled:bg-gray-300 disabled:cursor-not-allowed hover:bg-blue-700 transition-colors whitespace-nowrap"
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
                  className="inline-flex items-center gap-1.5 bg-blue-100 text-blue-800 px-2.5 py-1 rounded-full text-xs font-medium"
                >
                  <span>{filter.label}</span>
                  <button
                    onClick={() => filterHelpers.removeFilter(index)}
                    className="text-blue-600 hover:text-blue-800 transition-colors"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="flex items-center justify-between p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
            <div className="flex items-center">
              <AlertTriangle className="h-5 w-5 text-yellow-500 mr-2" />
              <span className="text-yellow-700 text-sm">{error}</span>
            </div>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => fetchBloodstreamData()}
              className="text-yellow-700 border-yellow-300 hover:bg-yellow-100"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Main Content */}
        {loading && (
          <div className="flex items-center justify-center h-64">
            <div className="text-gray-500">Loading MRSA bloodstream infection data...</div>
          </div>
        )}

        {!loading && (
          <div className="space-y-4">
            {/* Chart and Legend Layout */}
            <div className="flex gap-6">
              {/* Main Chart Area */}
              <div className="flex-1">
                <ResponsiveContainer width="100%" height={400}>
                  <PieChart>
                    <Pie
                      data={chartData}
                      cx="35%"
                      cy="50%"
                      labelLine={false}
                      outerRadius={180}
                      innerRadius={100}
                      fill="#8884d8"
                      dataKey="value"
                      stroke="#fff"
                      strokeWidth={1}
                    >
                      {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <text x="35%" y="50%" textAnchor="middle" dominantBaseline="middle" className="text-sm font-medium fill-gray-700">
                      MRSA BSI
                    </text>
                    <Tooltip 
                      formatter={(value: number) => [value, 'Count']}
                      labelFormatter={(label) => `${label} Cases`}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Legend */}
              <div className="lg:col-span-2 space-y-2 my-[25px] mx-[0px] mt-[100px] mr-[0px] mb-[20px] ml-[0px] px-[0px] py-[5px]">
                <h4 className="font-medium mb-4">
                  MRSA Distribution
                  <span className="text-sm font-normal text-gray-500 ml-2">
                    (Bloodstream Infections)
                  </span>
                </h4>
                <div className="flex items-start justify-between rounded mx-[0px] my-[2px] mt-[0px] mr-[0px] mb-[2px] ml-[0px] px-[8px] py-[4px] bg-gray-50">
                  <div className="flex items-start gap-3 flex-1">
                    <div className="w-3 h-3 rounded-full flex-shrink-0 mt-0.5 bg-gray-600" />
                    <span className="text-gray-700 text-sm truncate min-w-0">
                      Total BSI S. aureus Isolated Tested
                    </span>
                  </div>
                  <div className="text-right flex-shrink-0 ml-2">
                    <div className="text-sm font-semibold">
                      100%
                    </div>
                    <div className="text-xs text-gray-500">
                      {data.total} isolates
                    </div>
                  </div>
                </div>
                <div className="flex items-start justify-between rounded mx-[0px] my-[2px] mt-[0px] mr-[0px] mb-[2px] ml-[0px] px-[8px] py-[4px]">
                  <div className="flex items-start gap-3 flex-1">
                    <div 
                      className="w-3 h-3 rounded-full flex-shrink-0 mt-0.5"
                      style={{ backgroundColor: alertColor }}
                    />
                    <span className="text-gray-700 text-sm truncate min-w-0">
                      MRSA Positive Cases
                    </span>
                  </div>
                  <div className="text-right flex-shrink-0 ml-2">
                    <div className="text-sm font-semibold">
                      {resistanceRate.toFixed(1)}%
                    </div>
                    <div className="text-xs text-gray-500">
                      {data.resistant} cases
                    </div>
                  </div>
                </div>
                <div className="flex items-start justify-between rounded mx-[0px] my-[2px] mt-[0px] mr-[0px] mb-[2px] ml-[0px] px-[8px] py-[4px]">
                  <div className="flex items-start gap-3 flex-1">
                    <div 
                      className="w-3 h-3 rounded-full flex-shrink-0 mt-0.5 bg-gray-200"
                    />
                    <span className="text-gray-700 text-sm truncate min-w-0">
                      MSSA (Susceptible) Cases
                    </span>
                  </div>
                  <div className="text-right flex-shrink-0 ml-2">
                    <div className="text-sm font-semibold">
                      {(100 - resistanceRate).toFixed(1)}%
                    </div>
                    <div className="text-xs text-gray-500">
                      {data.total - data.resistant} cases
                    </div>
                  </div>
                </div>

                {/* Alert Level Indicator */}
                <div className="mt-4 pt-4 border-t border-gray-200">
                  <div className="text-center">
                    <div className={`inline-flex items-center gap-1 px-3 py-2 rounded-full text-sm font-medium ${
                      alertLevel === 'high' ? 'bg-red-100 text-red-800' :
                      alertLevel === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-green-100 text-green-800'
                    }`}>
                      {alertLevel === 'high' && <AlertTriangle className="h-4 w-4" />}
                      {alertLevel === 'medium' && <AlertTriangle className="h-4 w-4" />}
                      {alertLevel.charAt(0).toUpperCase() + alertLevel.slice(1)} Alert Level
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}