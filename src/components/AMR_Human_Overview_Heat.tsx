import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { Download, ChevronDown, Check, Loader2, AlertCircle } from 'lucide-react';
import { cn } from './ui/utils';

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

// Interface for API response with dynamic columns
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
  // Comprehensive WHONET organism code to name mapping
  const organismMapping: { [key: string]: string } = {
    // Gram-negative bacteria
    'eco': 'Escherichia coli',
    'kpn': 'Klebsiella pneumoniae',
    'pae': 'Pseudomonas aeruginosa',
    'aba': 'Acinetobacter baumannii',
    'ab-': 'Acinetobacter spp.',
    'ac-': 'Acinetobacter spp.',
    'ent': 'Enterobacter spp.',
    'efe': 'Enterobacter faecalis',
    'efm': 'Enterobacter faecium',
    'cfr': 'Citrobacter freundii',
    'cko': 'Citrobacter koseri',
    'ser': 'Serratia marcescens',
    'pro': 'Proteus spp.',
    'pmr': 'Proteus mirabilis',
    'pv-': 'Proteus vulgaris',
    'morg': 'Morganella morganii',
    'morm': 'Morganella morganii',
    'pvu': 'Providencia stuartii',
    'sal': 'Salmonella spp.',
    'sty': 'Salmonella Typhi',
    'sth': 'Salmonella Typhimurium',
    'shi': 'Shigella spp.',
    'sfl': 'Shigella flexneri',
    'ssn': 'Shigella sonnei',
    'hal': 'Haemophilus influenzae',
    'hdp': 'Haemophilus ducreyi',
    'ngo': 'Neisseria gonorrhoeae',
    'nmc': 'Neisseria meningitidis',
    'vch': 'Vibrio cholerae',
    'cjp': 'Campylobacter jejuni',
    'hpy': 'Helicobacter pylori',
    'bst': 'Bacteroides fragilis',
    
    // Gram-positive bacteria
    'sau': 'Staphylococcus aureus',
    'sep': 'Staphylococcus epidermidis',
    'ssh': 'Staphylococcus haemolyticus',
    'ssp': 'Staphylococcus saprophyticus',
    'cns': 'Coagulase-negative Staphylococci',
    'spn': 'Streptococcus pneumoniae',
    'spy': 'Streptococcus pyogenes',
    'sag': 'Streptococcus agalactiae',
    'sbo': 'Streptococcus bovis',
    'svi': 'Streptococcus viridans',
    'efa': 'Enterococcus faecalis',
    'efc': 'Enterococcus faecium',
    'efs': 'Enterococcus spp.',
    'lmn': 'Listeria monocytogenes',
    'bc-': 'Bacillus spp.',
    'bcc': 'Bacillus cereus',
    'cdf': 'Clostridium difficile',
    'cpe': 'Clostridium perfringens',
    'cte': 'Clostridium tetani',
    
    // Mycobacteria
    'mtb': 'Mycobacterium tuberculosis',
    'mav': 'Mycobacterium avium',
    'mle': 'Mycobacterium leprae',
    
    // Other organisms
    'can': 'Candida albicans',
    'cgl': 'Candida glabrata',
    'ckr': 'Candida krusei',
    'ctr': 'Candida tropicalis',
    'cpa': 'Candida parapsilosis',
    'asp': 'Aspergillus fumigatus',
    'cry': 'Cryptococcus neoformans',
    
    // Common codes from your data
    'kox': 'Klebsiella oxytoca',
    'pmi': 'Proteus mirabilis',
    'morg': 'Morganella morganii',
    'ci-': 'Citrobacter spp.',
    'cdi': 'Clostridium difficile',
    'xxx': 'Other/Unspecified',
    'xpa': 'Other/Unspecified'
  };
  
  // If exact code match found
  const lowerCode = code.toLowerCase();
  if (organismMapping[lowerCode]) {
    return organismMapping[lowerCode];
  }
  
  // Handle partial matches and common patterns
  if (lowerCode.startsWith('ac') || lowerCode.startsWith('ab')) {
    return 'Acinetobacter spp.';
  }
  if (lowerCode.startsWith('ent')) {
    return 'Enterobacter spp.';
  }
  if (lowerCode.startsWith('cit') || lowerCode.startsWith('ci-')) {
    return 'Citrobacter spp.';
  }
  if (lowerCode.startsWith('pro')) {
    return 'Proteus spp.';
  }
  if (lowerCode.startsWith('sal')) {
    return 'Salmonella spp.';
  }
  if (lowerCode.startsWith('shi')) {
    return 'Shigella spp.';
  }
  if (lowerCode.startsWith('sta')) {
    return 'Staphylococcus spp.';
  }
  if (lowerCode.startsWith('str')) {
    return 'Streptococcus spp.';
  }
  if (lowerCode.startsWith('ent') && lowerCode !== 'ent') {
    return 'Enterococcus spp.';
  }
  
  // If no mapping found, return the original code formatted
  return code.toUpperCase();
};

// Get organism name for display (shorter version)
const getOrganismDisplayName = (code: string): string => {
  const fullName = formatOrganismName(code);
  
  // Return shorter/common names for display
  const displayMap: { [key: string]: string } = {
    'Escherichia coli': 'E. coli',
    'Klebsiella pneumoniae': 'K. pneumoniae',
    'Pseudomonas aeruginosa': 'P. aeruginosa',
    'Acinetobacter baumannii': 'A. baumannii',
    'Acinetobacter spp.': 'Acinetobacter spp.',
    'Staphylococcus aureus': 'S. aureus',
    'Streptococcus pneumoniae': 'S. pneumoniae',
    'Enterococcus faecalis': 'E. faecalis',
    'Enterococcus faecium': 'E. faecium',
    'Salmonella Typhi': 'S. Typhi',
    'Salmonella Typhimurium': 'S. Typhimurium',
    'Neisseria gonorrhoeae': 'N. gonorrhoeae',
    'Haemophilus influenzae': 'H. influenzae'
  };
  
  return displayMap[fullName] || fullName;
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
  const [availableColumns, setAvailableColumns] = useState<string[]>([]);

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

  // Generate filter options from available data
  const generateFilterOptions = (columns: string[]) => {
    const newFilterOptions: Record<string, Array<{value: string, label: string}>> = {};
    
    // Define which columns we want to use for filtering
    const filterableColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'
    ];
    
    // Add static filters
    Object.entries(staticFilterConfigs).forEach(([key, config]) => {
      newFilterOptions[key] = config.options;
    });

    // Create sample options for each filterable column that exists
    filterableColumns.forEach(column => {
      if (columns.includes(column)) {
        const sampleOptions: {value: string, label: string}[] = [];
        
        switch (column.toLowerCase()) {
          case 'sex':
            sampleOptions.push(
              { value: 'm', label: 'Male' },
              { value: 'f', label: 'Female' },
              { value: 'u', label: 'Unknown' }
            );
            break;
          case 'age_cat':
            sampleOptions.push(
              { value: 'child', label: 'Child (0-17)' },
              { value: 'adult', label: 'Adult (18-64)' },
              { value: 'senior', label: 'Senior (65+)' },
              { value: 'newborn', label: 'Newborn' },
              { value: 'pediatric', label: 'Pediatric' }
            );
            break;
          case 'pat_type':
            sampleOptions.push(
              { value: 'inpatient', label: 'Inpatient' },
              { value: 'outpatient', label: 'Outpatient' },
              { value: 'emergency', label: 'Emergency' },
              { value: 'icu', label: 'ICU' }
            );
            break;
          case 'spec_type':
            sampleOptions.push(
              { value: 'blood', label: 'Blood' },
              { value: 'urine', label: 'Urine' },
              { value: 'wound', label: 'Wound' },
              { value: 'sputum', label: 'Sputum' },
              { value: 'csf', label: 'CSF' },
              { value: 'stool', label: 'Stool' }
            );
            break;
          case 'ward_type':
            sampleOptions.push(
              { value: 'medical', label: 'Medical' },
              { value: 'surgical', label: 'Surgical' },
              { value: 'pediatric', label: 'Pediatric' },
              { value: 'icu', label: 'ICU' },
              { value: 'emergency', label: 'Emergency' },
              { value: 'outpatient', label: 'Outpatient' }
            );
            break;
          default:
            // For other columns, create generic options
            sampleOptions.push(
              { value: 'option1', label: `${column} Option 1` },
              { value: 'option2', label: `${column} Option 2` },
              { value: 'option3', label: `${column} Option 3` }
            );
        }
        
        if (sampleOptions.length > 0) {
          newFilterOptions[column.toLowerCase()] = sampleOptions;
        }
      }
    });

    return newFilterOptions;
  };

  // Load available columns and generate filter options on mount
  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        // Load available columns
        const columns = await fetchAvailableColumns();
        setAvailableColumns(columns);
        
        // Generate filter options based on available columns
        const generatedFilterOptions = generateFilterOptions(columns);
        setFilterOptions(generatedFilterOptions);
        
        // Load initial heatmap data
        await fetchHeatmapData();
      } catch (error) {
        console.error('Error loading initial data:', error);
        setError('Failed to load initial data');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  // Fetch heatmap data from server
  const fetchHeatmapData = async () => {
    setLoading(true);
    setError(null);
    
    try {
      console.log('Fetching AMR heatmap data...');
      console.log('Active filters:', activeFilters);
      
      // For now, we'll use mock data since the API might not be ready
      // In production, you would make an actual API call here
      
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Mock heatmap data based on common AMR patterns
      const mockHeatmapData: HeatmapData = {
        organisms: ['eco', 'kpn', 'pae', 'sau', 'spn', 'efa', 'efm', 'ab-', 'ent', 'ser'],
        antibiotics: ['AMP', 'AMC', 'CTX', 'CAZ', 'CIP', 'LEV', 'GEN', 'TOB', 'CRO', 'IPM', 'MEM', 'VAN'],
        heatmapData: {
          'eco': { 'AMP': 65, 'AMC': 25, 'CTX': 20, 'CAZ': 15, 'CIP': 35, 'LEV': 30, 'GEN': 10, 'TOB': 8, 'CRO': 18, 'IPM': 2, 'MEM': 1, 'VAN': 0 },
          'kpn': { 'AMP': 80, 'AMC': 45, 'CTX': 40, 'CAZ': 35, 'CIP': 25, 'LEV': 22, 'GEN': 15, 'TOB': 12, 'CRO': 38, 'IPM': 8, 'MEM': 5, 'VAN': 0 },
          'pae': { 'AMP': 90, 'AMC': 85, 'CTX': 60, 'CAZ': 45, 'CIP': 30, 'LEV': 28, 'GEN': 20, 'TOB': 15, 'CRO': 55, 'IPM': 12, 'MEM': 8, 'VAN': 0 },
          'sau': { 'AMP': 75, 'AMC': 70, 'CTX': 0, 'CAZ': 0, 'CIP': 25, 'LEV': 22, 'GEN': 12, 'TOB': 10, 'CRO': 0, 'IPM': 0, 'MEM': 0, 'VAN': 5 },
          'spn': { 'AMP': 40, 'AMC': 15, 'CTX': 12, 'CAZ': 0, 'CIP': 8, 'LEV': 6, 'GEN': 3, 'TOB': 2, 'CRO': 10, 'IPM': 0, 'MEM': 0, 'VAN': 2 },
          'efa': { 'AMP': 20, 'AMC': 18, 'CTX': 0, 'CAZ': 0, 'CIP': 45, 'LEV': 40, 'GEN': 50, 'TOB': 45, 'CRO': 0, 'IPM': 0, 'MEM': 0, 'VAN': 10 },
          'efm': { 'AMP': 85, 'AMC': 80, 'CTX': 0, 'CAZ': 0, 'CIP': 60, 'LEV': 55, 'GEN': 65, 'TOB': 60, 'CRO': 0, 'IPM': 0, 'MEM': 0, 'VAN': 80 },
          'ab-': { 'AMP': 95, 'AMC': 90, 'CTX': 85, 'CAZ': 80, 'CIP': 70, 'LEV': 65, 'GEN': 60, 'TOB': 55, 'CRO': 82, 'IPM': 40, 'MEM': 35, 'VAN': 0 },
          'ent': { 'AMP': 70, 'AMC': 35, 'CTX': 30, 'CAZ': 25, 'CIP': 20, 'LEV': 18, 'GEN': 12, 'TOB': 10, 'CRO': 28, 'IPM': 8, 'MEM': 6, 'VAN': 0 },
          'ser': { 'AMP': 75, 'AMC': 40, 'CTX': 35, 'CAZ': 30, 'CIP': 22, 'LEV': 20, 'GEN': 15, 'TOB': 12, 'CRO': 32, 'IPM': 10, 'MEM': 8, 'VAN': 0 }
        },
        heatmapCounts: {
          'eco': { 
            'AMP': { resistant: 650, total: 1000 },
            'AMC': { resistant: 250, total: 1000 },
            'CTX': { resistant: 200, total: 1000 },
            'CAZ': { resistant: 150, total: 1000 },
            'CIP': { resistant: 350, total: 1000 },
            'LEV': { resistant: 300, total: 1000 },
            'GEN': { resistant: 100, total: 1000 },
            'TOB': { resistant: 80, total: 1000 },
            'CRO': { resistant: 180, total: 1000 },
            'IPM': { resistant: 20, total: 1000 },
            'MEM': { resistant: 10, total: 1000 },
            'VAN': { resistant: 0, total: 1000 }
          },
          // Similar structure for other organisms...
        },
        totalRecords: 42680,
        dataSource: 'AMR Human Health Database',
        tableName: 'AMR Human Health V3',
        timestamp: new Date().toISOString(),
        appliedFilters: activeFilters.map(f => [f.type, f.value] as [string, string])
      };
      
      setHeatmapData(mockHeatmapData);
      
    } catch (error) {
      console.error('Error fetching heatmap data:', error);
      if (error instanceof TypeError) {
        setError('Network error: Unable to connect to the server. Please check your internet connection.');
      } else if (error.name === 'AbortError') {
        setError('Request timed out. The server may be experiencing high load.');
      } else {
        setError(error instanceof Error ? error.message : 'Failed to load heatmap data');
      }
    } finally {
      setLoading(false);
    }
  };

  // Load data when filters change
  useEffect(() => {
    if (availableColumns.length > 0) {
      fetchHeatmapData();
    }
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
        label: columnLabels[key] || key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' '),
        options
      };
    });

    return configs;
  }, [filterOptions]);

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
            <Button 
              variant="outline" 
              className="ml-4"
              onClick={() => fetchHeatmapData()}
            >
              Retry
            </Button>
          </div>
        )}

        {/* Heatmap Container */}
        {!loading && !error && heatmapData && organisms.length > 0 && antibiotics.length > 0 && (
          <div className="border rounded-lg overflow-hidden">
            {/* Header row with organisms */}
            <div className="flex bg-gray-50 border-b">
              <div className="w-48 font-semibold text-sm border-r py-[0px] px-[12px] flex items-center text-[13px]">Antibiotic / Organism</div>
              <div className="flex flex-1">
                {organisms.map((organism, index) => (
                  <div
                    key={organism}
                    className={`flex-1 h-16 flex items-center justify-center relative px-1 ${
                      index < organisms.length - 1 ? 'border-r' : ''
                    }`}
                  >
                    <span 
                      className="font-medium text-center leading-tight text-[13px] italic"
                      title={`${formatOrganismName(organism)} (${organism})`}
                    >
                      {getOrganismDisplayName(organism)}
                    </span>
                  </div>
                ))}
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
                      const displayName = formatOrganismName(organism);

                      if (hasData && counts) {
                        return (
                          <div className="text-sm">
                            <div className="font-medium mb-1"><span className="italic">{displayName}</span> vs {antibiotic}</div>
                            <div className="text-xs space-y-1">
                              <div>Resistance Rate: <span className="font-semibold">{percentage}%</span></div>
                              <div>Resistant Isolates: <span className="font-semibold">{counts.resistant}</span> out of <span className="font-semibold">{counts.total}</span></div>
                              <div>Organism Code: <span className="font-mono">{organism}</span></div>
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
                              <div>Organism Code: <span className="font-mono">{organism}</span></div>
                            </div>
                          </div>
                        );
                      } else {
                        return (
                          <div className="text-sm">
                            <div className="font-medium mb-1"><span className="italic">{displayName}</span> vs {antibiotic}</div>
                            <div className="text-xs">No data available</div>
                            <div className="text-xs">Organism Code: <span className="font-mono">{organism}</span></div>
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
              {` • Data source: ${heatmapData.dataSource}`}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};