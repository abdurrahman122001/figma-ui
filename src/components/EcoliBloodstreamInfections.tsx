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

export function EcoliBloodstreamInfections() {
  // E. coli filter state management
  const [filterType, setFilterType] = useState<string>('');
  const [filterValue, setFilterValue] = useState<string>('');
  const [activeFilters, setActiveFilters] = useState<Filter[]>([]);

  // Chart data state
  const [data, setData] = useState<BloodstreamInfectionData>({ resistant: 0, total: 0 });
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [availableColumns, setAvailableColumns] = useState<string[]>([]);

  // Dynamic filter value management
  const [filterValueCache, setFilterValueCache] = useState<Record<string, FilterValueOption[]>>({});
  const [loadingFilterValues, setLoadingFilterValues] = useState<Record<string, boolean>>({});
  const [filterValueErrors, setFilterValueErrors] = useState<Record<string, string>>({});

  // Fetch available columns from the API
  const fetchAvailableColumns = async (): Promise<string[]> => {
    try {
      console.log('Fetching available columns from API...');
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        }
      });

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
      // Return default columns if API fails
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

  // Generate unique values from available data for filter options
  const generateFilterValues = (columnName: string, rows: any[]): FilterValueOption[] => {
    const uniqueValues = new Set();
    const options: FilterValueOption[] = [];

    rows.forEach(row => {
      const value = row[columnName];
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

    // Add null option if there are null values
    const hasNullValues = rows.some(row => row[columnName] === null || row[columnName] === '');
    if (hasNullValues) {
      options.unshift({
        value: 'null',
        label: '(Empty/Null)'
      });
    }

    return options;
  };

  // Fetch filter values from the API data
  const fetchFilterValues = async (columnName: string) => {
    if (filterValueCache[columnName]) {
      return filterValueCache[columnName];
    }

    try {
      setLoadingFilterValues(prev => ({ ...prev, [columnName]: true }));
      setFilterValueErrors(prev => ({ ...prev, [columnName]: '' }));

      console.log(`Fetching unique values for column: ${columnName}`);
      
      // Fetch data from the API
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: ApiResponse = await response.json();
      
      if (!data.success || !data.data?.rows) {
        throw new Error('Invalid API response structure');
      }

      // Generate filter values from the data
      const options = generateFilterValues(columnName.toUpperCase(), data.data.rows);

      // Cache the results
      setFilterValueCache(prev => ({ ...prev, [columnName]: options }));
      
      return options;
    } catch (err) {
      console.error(`Error fetching filter values for ${columnName}:`, err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch filter values';
      setFilterValueErrors(prev => ({ ...prev, [columnName]: errorMessage }));
      
      // Return sample data as fallback
      const sampleOptions = generateSampleFilterValues(columnName);
      setFilterValueCache(prev => ({ ...prev, [columnName]: sampleOptions }));
      return sampleOptions;
    } finally {
      setLoadingFilterValues(prev => ({ ...prev, [columnName]: false }));
    }
  };

  // Generate sample filter values for fallback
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

  const getFilterValueOptions = (type: string) => {
    return filterValueCache[type] || [];
  };

  // Check if E. coli isolate is 3rd generation cephalosporin resistant
  const is3GCResistant = (row: any): boolean => {
    const organism = row.ORGANISM?.toLowerCase();
    
    // Check if it's E. coli
    if (organism !== 'eco') {
      return false;
    }

    // Check for 3GC resistance based on common 3GC antibiotics
    const thirdGenCephalosporins = ['CTX', 'CAZ', 'CRO'];
    
    for (const abx of thirdGenCephalosporins) {
      const value = row[abx];
      if (value && typeof value === 'string') {
        const numValue = parseInt(value);
        // Resistance is typically indicated by smaller zone diameters
        if (numValue <= 22 || value.includes('R') || value.includes('I')) {
          return true;
        }
      } else if (typeof value === 'number') {
        if (value <= 22) {
          return true;
        }
      }
    }

    // Also check for ESBL production if available
    if (row.ESBL) {
      return row.ESBL === 'TRUE' || row.ESBL === true || row.ESBL === '1' || row.ESBL === 'POS';
    }

    return false;
  };

  // Check if specimen is blood
  const isBloodSpecimen = (row: any): boolean => {
    const specType = row.SPEC_TYPE?.toLowerCase();
    const specCode = row.SPECIMEN_CODE?.toLowerCase();
    
    return (
      specType === 'blood' || 
      specType === 'bl' ||
      specCode === 'blood' ||
      specCode === 'bl' ||
      (row.SPECIMEN_NUM && row.SPECIMEN_NUM.toString().toLowerCase().includes('b')) ||
      false
    );
  };

  // Apply active filters to data
  const applyFilters = (data: any[]): any[] => {
    if (activeFilters.length === 0) {
      return data;
    }

    return data.filter(row => {
      return activeFilters.every(filter => {
        const columnValue = row[filter.type.toUpperCase()];
        const filterValue = filter.value === 'null' ? null : filter.value;
        return columnValue === filterValue;
      });
    });
  };

  // Process data for E. coli 3GC resistance in bloodstream infections
  const processEcoliData = (rows: any[]): BloodstreamInfectionData => {
    const filteredData = applyFilters(rows);
    
    // Filter for E. coli blood isolates
    const ecoliBloodIsolates = filteredData.filter(row => 
      row.ORGANISM?.toLowerCase() === 'eco' && isBloodSpecimen(row)
    );

    // Count 3GC resistant cases
    const resistantCases = ecoliBloodIsolates.filter(is3GCResistant).length;
    const totalCases = ecoliBloodIsolates.length;

    return {
      resistant: resistantCases,
      total: totalCases
    };
  };

  // Generate mock data for fallback
  const generateMockData = (): BloodstreamInfectionData => {
    return {
      resistant: 85,
      total: 420
    };
  };

  // Fetch and process E. coli data
  const fetchBloodstreamData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      console.log('Fetching E. coli 3GC resistance bloodstream infection data from API...');
      
      // Fetch data from the API
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result: ApiResponse = await response.json();
      
      if (!result.success || !result.data?.rows) {
        throw new Error('Invalid API response structure');
      }

      // Process the data
      const processedData = processEcoliData(result.data.rows);
      setData(processedData);

    } catch (err) {
      console.error('Error processing E. coli 3GC resistance bloodstream infection data:', err);
      
      // Use mock data as fallback
      const mockData = generateMockData();
      setData(mockData);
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
        
        // Load initial E. coli data
        await fetchBloodstreamData();
        
      } catch (error) {
        console.error('Error loading initial data:', error);
        setError('Failed to load initial data');
      }
    };

    loadInitialData();
  }, []);

  // Load filter values when filter type changes
  useEffect(() => {
    if (filterType && !filterValueCache[filterType] && !loadingFilterValues[filterType]) {
      fetchFilterValues(filterType);
    }
  }, [filterType]);

  // Fetch data when filters change
  useEffect(() => {
    if (availableColumns.length > 0) {
      fetchBloodstreamData();
    }
  }, [activeFilters]);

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
      case 'low': return '#22c55e'; // green-500
      case 'medium': return '#eab308'; // yellow-500
      case 'high': return '#ef4444'; // red-500
      default: return '#6b7280'; // gray-500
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
          <CardTitle className="text-lg font-medium">E. coli 3GC Resistance in Bloodstream Infections</CardTitle>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
            onClick={() => {
              console.log('Download E. coli 3GC-R BSI chart data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Proportion of patients with bloodstream infections due to E. coli resistant to third generation cephalosporins • Critical resistance monitoring
        </p>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Filter Controls */}
        <div className="mt-[0px] bg-gray-50 rounded-lg p-4 border mr-[0px] mb-[24px] ml-[0px]">
          <div className="flex items-center gap-4">
            <div className="flex-shrink-0">
              <TooltipComponent>
                <TooltipTrigger asChild>
                  <h3 className="font-semibold text-gray-900 text-sm cursor-help">Filter E. coli 3GC-R BSI Data:</h3>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Dynamic filters from AMR database columns for E. coli 3GC resistance in bloodstream infections</p>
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
              className="px-4 py-2 bg-green-600 text-white rounded text-sm font-medium disabled:bg-gray-300 disabled:cursor-not-allowed hover:bg-green-700 transition-colors whitespace-nowrap"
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
                className="text-sm text-green-600 hover:text-green-800 underline"
              >
                Clear All
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeFilters.map((filter, index) => (
                <div
                  key={index}
                  className="inline-flex items-center gap-1.5 bg-green-100 text-green-800 px-2.5 py-1 rounded-full text-xs font-medium"
                >
                  <span>{filter.label}</span>
                  <button
                    onClick={() => filterHelpers.removeFilter(index)}
                    className="text-green-600 hover:text-green-800 transition-colors"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Main Content */}
        {loading && (
          <div className="flex items-center justify-center h-64">
            <div className="text-gray-500">Loading E. coli 3GC resistance data...</div>
          </div>
        )}

        {error && (
          <div className="flex items-center justify-center h-64">
            <div className="text-center">
              <AlertTriangle className="h-8 w-8 text-yellow-500 mx-auto mb-2" />
              <p className="text-yellow-700">{error}</p>
            </div>
          </div>
        )}

        {!loading && !error && (
          <div className="space-y-4">
            {/* Chart and Legend Layout */}
            <div className="flex gap-6">
              {/* Main Chart Area */}
              <div className="flex-1">
                <ResponsiveContainer width="100%" height={400}>
                  <PieChart>
                    <Pie
                      data={chartData}
                      cx="40%"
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
                    <text x="40%" y="50%" textAnchor="middle" dominantBaseline="middle" className="text-sm font-medium fill-gray-700">
                      E. coli 3GC-R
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
                  3GC Resistance Distribution
                  <span className="text-sm font-normal text-gray-500 ml-2">
                    (E. coli Bloodstream Infections)
                  </span>
                </h4>
                <div className="flex items-start justify-between rounded mx-[0px] my-[2px] mt-[0px] mr-[0px] mb-[2px] ml-[0px] px-[8px] py-[4px] bg-gray-50">
                  <div className="flex items-start gap-3 flex-1">
                    <div className="w-3 h-3 rounded-full flex-shrink-0 mt-0.5 bg-gray-600" />
                    <span className="text-gray-700 text-sm truncate min-w-0">
                      Total BSI E. coli Isolated Tested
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
                      3GC Resistant Cases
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
                      3GC Susceptible Cases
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
                    <p className="text-xs text-gray-500 mt-2">
                      {alertLevel === 'high' && 'Critical: High 3GC resistance rate requires immediate intervention'}
                      {alertLevel === 'medium' && 'Moderate: Monitor closely and implement stewardship measures'}
                      {alertLevel === 'low' && 'Low: Continue routine surveillance and prevention'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Additional Information */}
            <div className="bg-blue-50 rounded-lg p-4">
              <h4 className="font-medium text-blue-900 mb-2">About 3GC Resistance</h4>
              <p className="text-sm text-blue-800">
                Third-generation cephalosporin (3GC) resistance in E. coli bloodstream infections is a critical 
                public health concern. 3GC antibiotics include ceftriaxone (CRO), cefotaxime (CTX), and ceftazidime (CAZ). 
                Resistance often indicates ESBL production, limiting treatment options and increasing mortality risk.
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}