import React, { useState, useEffect } from 'react';
import { Tooltip as TooltipComponent, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { SearchableSelect } from './SearchableSelect';
import { MDRIncidenceDemographics } from './MDR_Incidence_Demographics';
import { MDRBacteriaIntegrated } from './MDR_Bacteria_Integrated';

interface FilterOption {
  value: string;
  label: string;
}

interface ActiveFilter {
  column: string;
  value: string;
  label: string;
}

interface FilterValues {
  [key: string]: FilterOption[];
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

export function MDRProfileMain() {
  // Filter state
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [filterType, setFilterType] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [filterValues, setFilterValues] = useState<FilterValues>({});
  const [loadingFilterValues, setLoadingFilterValues] = useState<{ [key: string]: boolean }>({});
  const [filterValueErrors, setFilterValueErrors] = useState<{ [key: string]: boolean }>({});

  // Filter type options
  const filterTypeOptions: FilterOption[] = [
    { value: 'SEX', label: 'Sex' },
    { value: 'AGE_CAT', label: 'Age Category' },
    { value: 'PAT_TYPE', label: 'Patient Type' },
    { value: 'WARD', label: 'Ward' },
    { value: 'INSTITUT', label: 'Institution' },
    { value: 'DEPARTMENT', label: 'Department' },
    { value: 'WARD_TYPE', label: 'Ward Type' },
    { value: 'SPEC_TYPE', label: 'Specimen Type' },
    { value: 'LOCAL_SPEC', label: 'Local Specimen' },
    { value: 'YEAR_SPEC', label: 'Year Specimen' },
    { value: 'YEAR_REP', label: 'Year Report' }
  ];

  // Fetch all data from the API
  const fetchAllData = async () => {
    try {
      console.log('Fetching all data from API...');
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
      
      if (data.success && data.data?.rows) {
        return data.data.rows;
      } else {
        throw new Error('Invalid API response structure');
      }
    } catch (error) {
      console.error('Error fetching data from API:', error);
      // Return sample data as fallback
      return generateSampleData();
    }
  };

  // Generate sample data for fallback
  const generateSampleData = () => {
    const sampleData = [];
    const institutions = ['General Hospital', 'Teaching Hospital', 'Private Clinic'];
    const wards = ['Medical Ward', 'Surgical Ward', 'ICU', 'Emergency', 'Pediatrics'];
    const specimenTypes = ['Blood', 'Urine', 'Wound', 'Sputum', 'CSF'];
    const sexes = ['Male', 'Female'];
    const ageCategories = ['Child', 'Adult', 'Senior'];
    const patientTypes = ['Inpatient', 'Outpatient', 'Emergency'];
    
    for (let i = 0; i < 100; i++) {
      sampleData.push({
        SEX: sexes[Math.floor(Math.random() * sexes.length)],
        AGE_CAT: ageCategories[Math.floor(Math.random() * ageCategories.length)],
        PAT_TYPE: patientTypes[Math.floor(Math.random() * patientTypes.length)],
        WARD: wards[Math.floor(Math.random() * wards.length)],
        INSTITUT: institutions[Math.floor(Math.random() * institutions.length)],
        DEPARTMENT: 'Medicine',
        WARD_TYPE: 'Medical',
        SPEC_TYPE: specimenTypes[Math.floor(Math.random() * specimenTypes.length)],
        LOCAL_SPEC: 'Blood Culture',
        YEAR_SPEC: '2024',
        YEAR_REP: '2024'
      });
    }
    
    return sampleData;
  };

  // Fetch filter values from API data
  const fetchFilterValues = async (columnName: string) => {
    if (filterValues[columnName]) return; // Already loaded

    try {
      setLoadingFilterValues(prev => ({ ...prev, [columnName]: true }));
      setFilterValueErrors(prev => ({ ...prev, [columnName]: false }));

      console.log(`Fetching filter values for: ${columnName}`);

      // Fetch all data and extract unique values for the column
      const allData = await fetchAllData();
      
      const uniqueValues = new Set();
      allData.forEach((row: any) => {
        const value = row[columnName];
        if (value !== undefined && value !== null && value !== '') {
          uniqueValues.add(value);
        }
      });

      // Convert to options and sort
      const options = Array.from(uniqueValues)
        .map((value: any) => ({
          value: String(value),
          label: String(value)
        }))
        .sort((a: FilterOption, b: FilterOption) => a.label.localeCompare(b.label));

      // Add null option if there are null values
      const hasNullValues = allData.some((row: any) => row[columnName] === null || row[columnName] === '');
      if (hasNullValues) {
        options.unshift({
          value: 'null',
          label: '(Empty/Null)'
        });
      }

      setFilterValues(prev => ({ ...prev, [columnName]: options }));
      console.log(`Loaded ${options.length} values for ${columnName}`);

    } catch (error) {
      console.error(`Error fetching ${columnName} filter values:`, error);
      setFilterValueErrors(prev => ({ ...prev, [columnName]: true }));
      
      // Set sample filter values as fallback
      const sampleOptions = generateSampleFilterValues(columnName);
      setFilterValues(prev => ({ ...prev, [columnName]: sampleOptions }));
    } finally {
      setLoadingFilterValues(prev => ({ ...prev, [columnName]: false }));
    }
  };

  // Generate sample filter values for fallback
  const generateSampleFilterValues = (columnName: string): FilterOption[] => {
    const sampleData: Record<string, string[]> = {
      SEX: ['Male', 'Female'],
      AGE_CAT: ['Child', 'Adult', 'Senior', 'Newborn'],
      PAT_TYPE: ['Inpatient', 'Outpatient', 'Emergency', 'ICU'],
      WARD: ['Medical Ward', 'Surgical Ward', 'ICU', 'Emergency', 'Pediatrics'],
      INSTITUT: ['General Hospital', 'Teaching Hospital', 'Private Clinic', 'Community Health Center'],
      DEPARTMENT: ['Medicine', 'Surgery', 'Pediatrics', 'Obstetrics', 'Emergency'],
      WARD_TYPE: ['Medical', 'Surgical', 'ICU', 'Emergency', 'Outpatient'],
      SPEC_TYPE: ['Blood', 'Urine', 'Wound', 'Sputum', 'CSF', 'Stool'],
      LOCAL_SPEC: ['Blood Culture', 'Urine Culture', 'Wound Swab', 'Sputum Sample'],
      YEAR_SPEC: ['2023', '2024', '2025'],
      YEAR_REP: ['2023', '2024', '2025']
    };

    const values = sampleData[columnName] || ['Sample Value 1', 'Sample Value 2', 'Sample Value 3'];
    return values.map(value => ({ value, label: value }));
  };

  // Load filter values when filter type is selected
  useEffect(() => {
    if (filterType) {
      fetchFilterValues(filterType);
    }
  }, [filterType]);

  // Get filter value options for current filter type
  const getFilterValueOptions = (filterType: string): FilterOption[] => {
    if (!filterType) return [];
    return filterValues[filterType] || [];
  };

  // Filter management helpers
  const filterHelpers = {
    addFilter: () => {
      if (!filterType || !filterValue) return;

      const typeLabel = filterTypeOptions.find(opt => opt.value === filterType)?.label || filterType;
      const valueLabel = getFilterValueOptions(filterType).find(opt => opt.value === filterValue)?.label || filterValue;

      const newFilter: ActiveFilter = {
        column: filterType,
        value: filterValue,
        label: `${typeLabel}: ${valueLabel}`
      };

      // Avoid duplicate filters
      const exists = activeFilters.some(filter => 
        filter.column === newFilter.column && filter.value === newFilter.value
      );

      if (!exists) {
        setActiveFilters([...activeFilters, newFilter]);
        console.log('Added filter:', newFilter);
      }

      // Reset filter inputs
      setFilterType('');
      setFilterValue('');
    },

    removeFilter: (index: number) => {
      const removedFilter = activeFilters[index];
      const newFilters = activeFilters.filter((_, i) => i !== index);
      setActiveFilters(newFilters);
      console.log('Removed filter:', removedFilter);
    },

    clearAllFilters: () => {
      setActiveFilters([]);
      console.log('Cleared all filters');
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Controls */}
      <div className="bg-gray-50 rounded-lg p-4 border">
        <div className="flex items-center gap-4">
          <div className="flex-shrink-0">
            <TooltipComponent>
              <TooltipTrigger asChild>
                <h3 className="font-semibold text-gray-900 text-sm cursor-help">Filter MDR Data:</h3>
              </TooltipTrigger>
              <TooltipContent>
                <p>Dynamic filters from AMR database columns</p>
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
            className="px-4 py-2 bg-gray-600 text-white rounded text-sm font-medium disabled:bg-gray-300 disabled:cursor-not-allowed hover:bg-gray-700 transition-colors whitespace-nowrap"
          >
            Add Filter
          </button>
        </div>
      </div>
      
      {/* Active Filters Display */}
      {activeFilters.length > 0 && (
        <div>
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

          {/* Filter Tags */}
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

      {/* MDR Components Grid */}
      <div className="space-y-6">
      
      {/* Two Donut Charts Side by Side */}
      <MDRBacteriaIntegrated activeFilters={activeFilters} />   

      {/* MDRO Incidence Demographics - Full Width */}
      <MDRIncidenceDemographics activeFilters={activeFilters} />
        
      </div>
    </div>
  );
}