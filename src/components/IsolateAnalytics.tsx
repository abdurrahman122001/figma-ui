import React, { useState, useEffect } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Tooltip as TooltipComponent, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { Table as TableComponent, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Download, Table } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';
import { AMR_Human_Pathogen_RProfile } from './AMR_Human_Pathogen_RProfile';

interface Filter {
  type: string;
  value: string;
  label: string;
}

interface FilterValueOption {
  value: string;
  label: string;
}

interface DistributionData {
  name: string;
  value: number;
  percentage: number;
  color: string;
}

interface CategoryOption {
  key: string;
  column: string;
  title: string;
  description: string;
  palette: string[];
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

// Color palettes for different chart categories - all vibrant and distinguishable
const COLOR_PALETTES = {
  demographics: ['#3b82f6', '#ec4899', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#84cc16'],
  clinical: ['#7c3aed', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#84cc16'],
  institutions: ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#84cc16'],
  specimens: ['#059669', '#10b981', '#34d399', '#f59e0b', '#3b82f6', '#8b5cf6', '#ec4899', '#ef4444'],
  years: ['#dc2626', '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#06b6d4'],
  wards: ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'],
  default: ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16']
};

// Function to get organism scientific abbreviation following standard convention
const getOrganismAbbreviation = (fullName: string): string => {
  const normalizedName = fullName.trim();
  
  // Common organism abbreviations following scientific convention
  const organismMap: { [key: string]: string } = {
    'Escherichia coli': 'E. coli',
    'Staphylococcus aureus': 'S. aureus',
    'Klebsiella pneumoniae': 'K. pneumoniae', 
    'Pseudomonas aeruginosa': 'P. aeruginosa',
    'Enterococcus faecalis': 'E. faecalis',
    'Enterococcus faecium': 'E. faecium',
    'Acinetobacter baumannii': 'A. baumannii',
    'Streptococcus pneumoniae': 'S. pneumoniae',
    'Streptococcus pyogenes': 'S. pyogenes',
    'Streptococcus agalactiae': 'S. agalactiae',
    'Haemophilus influenzae': 'H. influenzae',
    'Neisseria gonorrhoeae': 'N. gonorrhoeae',
    'Neisseria meningitidis': 'N. meningitidis',
    'Salmonella enterica': 'S. enterica',
    'Salmonella typhimurium': 'S. typhimurium',
    'Shigella species': 'Shigella spp.',
    'Proteus mirabilis': 'P. mirabilis',
    'Proteus vulgaris': 'P. vulgaris',
    'Enterobacter cloacae': 'E. cloacae',
    'Serratia marcescens': 'S. marcescens',
    'Citrobacter freundii': 'C. freundii',
    'Morganella morganii': 'M. morganii',
    'Providencia stuartii': 'P. stuartii',
    'Stenotrophomonas maltophilia': 'S. maltophilia',
    'Burkholderia cepacia': 'B. cepacia',
    'Clostridium difficile': 'C. difficile',
    'Bacteroides fragilis': 'B. fragilis',
    'Candida albicans': 'C. albicans',
    'Candida glabrata': 'C. glabrata',
    'Candida parapsilosis': 'C. parapsilosis',
    'Candida tropicalis': 'C. tropicalis',
    'Aspergillus fumigatus': 'A. fumigatus',
    // WHONET codes
    'eco': 'E. coli',
    'kpn': 'K. pneumoniae',
    'pae': 'P. aeruginosa',
    'sau': 'S. aureus',
    'spn': 'S. pneumoniae',
    'efa': 'E. faecalis',
    'efm': 'E. faecium',
    'ab-': 'Acinetobacter spp.',
    'abu': 'A. baumannii',
    'sal': 'Salmonella spp.',
    'shi': 'Shigella spp.',
    'ent': 'Enterobacter spp.',
    'ser': 'S. marcescens',
    'pro': 'Proteus spp.',
    'cit': 'Citrobacter spp.',
    'ngo': 'N. gonorrhoeae'
  };

  // Return mapped abbreviation if available, otherwise try to create one
  if (organismMap[normalizedName]) {
    return organismMap[normalizedName];
  }

  // Auto-generate abbreviation for unmapped organisms
  const words = normalizedName.split(' ');
  if (words.length >= 2) {
    return `${words[0][0]}. ${words[1]}`;
  }

  // Return original name if can't abbreviate
  return normalizedName;
};

// Category options for the dropdown
const CATEGORY_OPTIONS: CategoryOption[] = [
  {
    key: 'organism',
    column: 'ORGANISM',
    title: 'Organism Distribution',
    description: 'Breakdown of bacterial isolates by organism species',
    palette: COLOR_PALETTES.clinical
  },
  {
    key: 'org_type',
    column: 'ORG_TYPE',
    title: 'Organism Type Distribution',
    description: 'Gram-positive vs Gram-negative organism classification',
    palette: COLOR_PALETTES.demographics
  },
  {
    key: 'sex',
    column: 'SEX',
    title: 'Sex Distribution',
    description: 'Gender breakdown of bacterial isolates',
    palette: COLOR_PALETTES.demographics
  },
  {
    key: 'age_cat',
    column: 'AGE_CAT',
    title: 'Age Category Distribution',
    description: 'Age group breakdown of isolates',
    palette: COLOR_PALETTES.demographics
  },
  {
    key: 'institut',
    column: 'INSTITUT',
    title: 'Institution Distribution',
    description: 'Isolates by healthcare institution',
    palette: COLOR_PALETTES.institutions
  },
  {
    key: 'ward',
    column: 'WARD',
    title: 'Ward Distribution',
    description: 'Isolates by hospital ward',
    palette: COLOR_PALETTES.wards
  },
  {
    key: 'ward_type',
    column: 'WARD_TYPE',
    title: 'Ward Type Distribution',
    description: 'Isolates by type of ward',
    palette: COLOR_PALETTES.clinical
  },
  {
    key: 'pat_type',
    column: 'PAT_TYPE',
    title: 'Patient Type Distribution',
    description: 'Inpatient vs outpatient breakdown',
    palette: COLOR_PALETTES.default
  },
  {
    key: 'spec_type',
    column: 'SPEC_TYPE',
    title: 'Specimen Type Distribution',
    description: 'Types of specimens collected',
    palette: COLOR_PALETTES.specimens
  },
  {
    key: 'year_spec',
    column: 'YEAR_SPEC',
    title: 'Collection Year Distribution',
    description: 'Isolates by year of specimen collection',
    palette: COLOR_PALETTES.years
  }
];

// Custom tooltip component for isolate data
const IsolateTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
        <p className="font-semibold text-gray-900">{data.name}</p>
        <p className="text-sm text-gray-600">
          <span className="font-medium">{data.value.toLocaleString()}</span> isolates
        </p>
        <p className="text-sm text-gray-600">
          <span className="font-medium">{data.percentage.toFixed(1)}%</span> of total
        </p>
      </div>
    );
  }
  return null;
};

export function IsolateAnalytics() {
  // Category selection state management
  const [selectedCategory, setSelectedCategory] = useState('organism'); // Default to organism
  
  // View mode state management
  const [showTable, setShowTable] = useState(false);
  
  // Filter state management
  const [filterType, setFilterType] = useState<string>('');
  const [filterValue, setFilterValue] = useState<string>('');
  const [activeFilters, setActiveFilters] = useState<Filter[]>([]);
  
  // Data state management
  const [distributionData, setDistributionData] = useState<DistributionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalRecords, setTotalRecords] = useState(0);
  const [availableColumns, setAvailableColumns] = useState<string[]>([]);
  
  // Dynamic filter value management
  const [filterValueCache, setFilterValueCache] = useState<Record<string, FilterValueOption[]>>({});
  const [loadingFilterValues, setLoadingFilterValues] = useState<Record<string, boolean>>({});
  const [filterValueErrors, setFilterValueErrors] = useState<Record<string, string>>({});

  // Get current category option
  const currentCategory = CATEGORY_OPTIONS.find(cat => cat.key === selectedCategory) || CATEGORY_OPTIONS[0];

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
  const generateFilterTypeOptions = (columns: string[]) => {
    const filterableColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP',
      'ORGANISM', 'ORG_TYPE', 'SPECIES', 'COUNTY', 'DISTRICT'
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
      local_spec: ['Blood Culture', 'Urine Culture', 'Wound Swab', 'Sputum Sample'],
      year_spec: ['2023', '2024', '2025'],
      year_rep: ['2023', '2024', '2025'],
      organism: ['E. coli', 'K. pneumoniae', 'S. aureus', 'P. aeruginosa', 'A. baumannii'],
      org_type: ['Gram-negative', 'Gram-positive', 'Fungus', 'Other'],
      species: ['Human', 'Animal', 'Environmental'],
      county: ['County A', 'County B', 'County C'],
      district: ['District 1', 'District 2', 'District 3']
    };

    const values = sampleData[columnName] || ['Sample Value 1', 'Sample Value 2', 'Sample Value 3'];
    return values.map(value => ({ value, label: value }));
  };

  const getFilterValueOptions = (type: string) => {
    return filterValueCache[type] || [];
  };

  // Load available columns and filter values on mount
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        setLoading(true);
        const columns = await fetchAvailableColumns();
        setAvailableColumns(columns);
        
        // Pre-load common filter values
        const commonFilters = ['sex', 'age_cat', 'pat_type', 'spec_type', 'organism'];
        commonFilters.forEach(filter => {
          if (!filterValueCache[filter]) {
            fetchFilterValues(filter);
          }
        });
        
      } catch (error) {
        console.error('Error loading initial data:', error);
        setError('Failed to load initial data');
      } finally {
        setLoading(false);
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

  // Generate distribution data from API response
  const generateDistributionData = (rows: any[], column: string): DistributionData[] => {
    const distribution: Record<string, number> = {};
    let total = 0;

    // Count occurrences of each value in the column
    rows.forEach(row => {
      const value = row[column];
      const key = value !== undefined && value !== null && value !== '' ? String(value) : 'Unknown';
      
      if (!distribution[key]) {
        distribution[key] = 0;
      }
      distribution[key]++;
      total++;
    });

    // Convert to array and calculate percentages
    const result = Object.entries(distribution)
      .map(([name, value], index) => ({
        name,
        value,
        percentage: total > 0 ? (value / total) * 100 : 0,
        color: currentCategory.palette[index % currentCategory.palette.length]
      }))
      .sort((a, b) => b.value - a.value); // Sort by count descending

    return result;
  };

  // Fetch distribution data from the API
  const fetchDistributionData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      console.log('🔍 Fetching distribution data for:', currentCategory.column);
      console.log('  - Active filters:', activeFilters);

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
      
      if (!result.success || !result.data) {
        throw new Error('Invalid API response structure');
      }

      console.log('📊 Raw API data received:', result.data);

      let filteredRows = result.data.rows;

      // Apply active filters
      if (activeFilters.length > 0) {
        filteredRows = result.data.rows.filter(row => {
          return activeFilters.every(filter => {
            const columnValue = row[filter.type.toUpperCase()];
            const filterValue = filter.value === 'null' ? null : filter.value;
            return columnValue === filterValue;
          });
        });
      }

      console.log('🎯 Filtered rows count:', filteredRows.length);

      // Generate distribution data
      const processedData = generateDistributionData(filteredRows, currentCategory.column);
      
      console.log('📈 Processed distribution data:', processedData);

      setDistributionData(processedData);
      setTotalRecords(filteredRows.length);

    } catch (error) {
      console.error(`Error fetching distribution data for ${currentCategory.column}:`, error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to load distribution data';
      setError(errorMessage);
      
      // Set fallback mock data
      const mockData = generateMockDistributionData();
      setDistributionData(mockData);
      setTotalRecords(mockData.reduce((sum, item) => sum + item.value, 0));
    } finally {
      setLoading(false);
    }
  };

  // Generate mock distribution data for fallback
  const generateMockDistributionData = (): DistributionData[] => {
    const mockData: Record<string, Record<string, number>> = {
      organism: {
        'E. coli': 1200,
        'K. pneumoniae': 850,
        'S. aureus': 750,
        'P. aeruginosa': 600,
        'A. baumannii': 450,
        'E. faecalis': 300,
        'S. pneumoniae': 250,
        'Other': 400
      },
      sex: {
        'Male': 2200,
        'Female': 1800
      },
      age_cat: {
        'Child': 800,
        'Adult': 2500,
        'Senior': 700
      },
      spec_type: {
        'Blood': 1200,
        'Urine': 1800,
        'Wound': 600,
        'Sputum': 400
      },
      ward: {
        'Medical': 1500,
        'Surgical': 1200,
        'ICU': 800,
        'Emergency': 500
      }
    };

    const data = mockData[selectedCategory] || {
      'Category 1': 1000,
      'Category 2': 800,
      'Category 3': 600,
      'Category 4': 400,
      'Category 5': 200
    };

    const total = Object.values(data).reduce((sum, count) => sum + count, 0);
    
    return Object.entries(data).map(([name, value], index) => ({
      name,
      value,
      percentage: (value / total) * 100,
      color: currentCategory.palette[index % currentCategory.palette.length]
    }));
  };

  // Load data when category or filters change
  useEffect(() => {
    if (availableColumns.length > 0) {
      fetchDistributionData();
    }
  }, [selectedCategory, currentCategory, activeFilters, availableColumns]);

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

  // Generate filter type options based on available columns
  const filterTypeOptions = generateFilterTypeOptions(availableColumns);

  return (
    <div className="space-y-6">
      {/* Pathogen Resistance Profiles */}
      <AMR_Human_Pathogen_RProfile />
      
      {/* Isolate Distribution Analysis */}
      <Card className="border border-gray-200">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-medium">
            {currentCategory.title} - Specimen Distribution Analysis
          </CardTitle>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className={`h-8 w-8 px-[5px] py-[0px] ${ 
                showTable 
                  ? 'text-blue-600 bg-blue-50 hover:text-blue-700 hover:bg-blue-100' 
                  : 'text-gray-500 hover:text-gray-700'
              }`}
              onClick={() => {
                setShowTable(!showTable);
                console.log(`${showTable ? 'Show chart' : 'Show table'} view for ${currentCategory.title} data`);
              }}
            >
              <Table className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
              onClick={() => {
                console.log(`Download ${currentCategory.title} chart data`);
                // TODO: Implement download functionality
              }}
            >
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-600 m-[0px]">
            {currentCategory.description} • 
            {activeFilters.length > 0 ? (
              <span className="font-medium text-blue-600 ml-1"> 
                Filtered ({activeFilters.length} filter{activeFilters.length === 1 ? '' : 's'}): {totalRecords.toLocaleString()} records
              </span>
            ) : (
              <span className="text-gray-700 ml-1"> Total: {totalRecords.toLocaleString()} records</span>
            )}

            {loading && (
              <span className="ml-2 text-gray-500 italic">
                (Updating...)
              </span>
            )}
          </p>
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600">Category:</span>
            <div className="w-40">
              <SearchableSelect
                value={selectedCategory}
                onValueChange={setSelectedCategory}
                options={CATEGORY_OPTIONS.map(cat => ({
                  value: cat.key,
                  label: cat.title.replace(' Distribution', '')
                }))}
                placeholder="Select category..."
                className="w-full text-sm"
              />
            </div>
          </div>
        </div>
        
        {/* Filter Tool */}
        <div className="mt-4 bg-gray-50 rounded-lg p-4 border">
          <div className="flex items-center gap-4">
            <div className="flex-shrink-0">
              <TooltipComponent>
                <TooltipTrigger asChild>
                  <h3 className="font-semibold text-gray-900 text-sm cursor-help">Filter Isolate Data:</h3>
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
          <div className="mt-4">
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
      </CardHeader>

      <CardContent className="pt-[0px] pr-[24px] pb-[35px] pl-[24px]">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
            <p className="text-red-700 text-sm">
              <strong>⚠️ Data Error:</strong> {error}
            </p>
            <p className="text-red-600 text-xs mt-1">
              Using sample data. Please check your connection and try again.
            </p>
          </div>
        )}
        
        {showTable ? (
          /* Table View */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-medium">
                {currentCategory.title} Distribution Data Table
              </h4>
              <span className="text-sm text-gray-500">
                Showing all {distributionData.length} {currentCategory.title.toLowerCase()} entries
              </span>
            </div>
            
            {loading ? (
              <div className="flex items-center justify-center h-[400px]">
                <div className="text-center">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
                  <p className="text-gray-600">Loading {currentCategory.title.toLowerCase()} distribution...</p>
                </div>
              </div>
            ) : (
              <div className="border rounded-lg">
                <TableComponent>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">#</TableHead>
                      <TableHead className="flex-1">Category</TableHead>
                      <TableHead className="w-24 text-right">Count</TableHead>
                      <TableHead className="w-24 text-right">Percentage</TableHead>
                      <TableHead className="w-16"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {distributionData.map((item, index) => (
                      <TableRow key={index}>
                        <TableCell className="font-medium text-gray-500">
                          {index + 1}
                        </TableCell>
                        <TableCell>
                          <div className="max-w-md">
                            {item.name}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {item.value.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {item.percentage.toFixed(1)}%
                        </TableCell>
                        <TableCell>
                          <div 
                            className="w-4 h-4 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </TableComponent>
              </div>
            )}
          </div>
        ) : (
          /* Chart View */
          <div className="flex gap-6">
            {/* Main Chart Area */}
            <div className="flex-1">
              {loading ? (
                <div className="flex items-center justify-center h-[400px]">
                  <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
                    <p className="text-gray-600">Loading {currentCategory.title.toLowerCase()} distribution...</p>
                  </div>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={400}>
                  <PieChart>
                    <Pie
                      data={distributionData}
                      cx="40%"
                      cy="50%"
                      labelLine={false}
                      outerRadius={180}
                      innerRadius={100}
                      fill="#8884d8"
                      dataKey="percentage"
                      stroke="#fff"
                      strokeWidth={1}
                    >
                      {distributionData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <text x="40%" y="50%" textAnchor="middle" dominantBaseline="middle" className="text-sm font-medium fill-gray-700">
                      {currentCategory.title}
                    </text>
                    <Tooltip content={<IsolateTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Legend */}
            <div className="lg:col-span-2 space-y-2 my-[25px] mx-[0px] mt-[25px] mr-[0px] mb-[20px] ml-[0px] px-[0px] py-[5px]">
              <h4 className="font-medium mb-4">
                {currentCategory.title} Categories
                <span className="text-sm font-normal text-gray-500 ml-2">
                  (Top 10 shown)
                </span>
              </h4>
              {loading ? (
                [1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="flex items-start justify-between rounded mx-[0px] my-[2px] mt-[0px] mr-[0px] mb-[2px] ml-[0px] px-[8px] py-[4px]">
                    <div className="flex items-start gap-3 flex-1">
                      <div className="w-3 h-3 rounded-full flex-shrink-0 mt-0.5 bg-gray-200 animate-pulse" />
                      <div className="h-4 bg-gray-200 rounded animate-pulse flex-1" />
                    </div>
                    <div className="text-right flex-shrink-0 ml-2">
                      <div className="h-4 w-12 bg-gray-200 rounded animate-pulse" />
                    </div>
                  </div>
                ))
              ) : (
                distributionData.slice(0, 10).map((item, index) => (
                  <div key={index} className="flex items-start justify-between rounded mx-[0px] my-[2px] mt-[0px] mr-[0px] mb-[2px] ml-[0px] px-[8px] py-[4px]">
                    <div className="flex items-start gap-3 flex-1">
                      <div 
                        className="w-3 h-3 rounded-full flex-shrink-0 mt-0.5"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-gray-700 text-sm truncate min-w-0">
                        {selectedCategory === 'organism' ? (
                          <>
                            <span className="font-mono">{getOrganismAbbreviation(item.name)}</span> {item.name.substring(0, 35)}
                          </>
                        ) : (
                          item.name
                        )}
                      </span>
                    </div>
                    <div className="text-right flex-shrink-0 ml-2">
                      <div className="text-sm font-semibold">
                        {item.percentage.toFixed(1)}%
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
        
        {/* Footer */}
        <div className="mt-[30px] pt-4 border-t border-gray-200 mr-[0px] mb-[0px] ml-[0px]">
          <p className="text-xs text-gray-500">
            Isolate distribution analysis from AMR surveillance database. Showing {currentCategory.title.toLowerCase()} composition across {totalRecords.toLocaleString()} total isolates.
          </p>
        </div>
      </CardContent>
    </Card>
    </div>
  );
}
