import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Download } from 'lucide-react';

interface FilterOption {
  value: string;
  label: string;
}

interface ActiveFilter {
  type: string;
  value: string;
  label: string;
}

interface FilterHelpers {
  addFilter: () => void;
  removeFilter: (index: number) => void;
  clearAllFilters: () => void;
}

interface AMU_Human_Quality_HeatProps {
  regionFilterType?: string;
  setRegionFilterType?: (value: string) => void;
  regionFilterValue?: string;
  setRegionFilterValue?: (value: string) => void;
  regionActiveFilters?: ActiveFilter[];
  regionFilterHelpers?: FilterHelpers;
  filterTypeOptions?: FilterOption[];
  getFilterValueOptions?: (type: string) => FilterOption[];
}

export function AMU_Human_Quality_Heat({
  regionFilterType = '',
  setRegionFilterType = () => {},
  regionFilterValue = '',
  setRegionFilterValue = () => {},
  regionActiveFilters = [],
  regionFilterHelpers = { addFilter: () => {}, removeFilter: () => {}, clearAllFilters: () => {} },
  filterTypeOptions = [],
  getFilterValueOptions = () => []
}: AMU_Human_Quality_HeatProps) {
  const [viewBy, setViewBy] = useState('region');
  
  // Quality indicators
  const qualityIndicators = ['Reason in Notes', 'Guideline Compliant', 'Culture Taken', 'Directed Therapy', 'Biomarker Used', 'Review Date'];

  // Generate mock data based on view selection
  const getViewByData = () => {
    switch (viewBy) {
      case 'region':
        return [
          { category: 'AFR', values: [88.0, 80.6, 75.5, 5.7, 87.2, 39.9] },
          { category: 'ASR', values: [92.0, 84.6, 79.5, 7.7, 91.2, 43.9] },
          { category: 'BAR', values: [87.0, 78.6, 73.5, 4.7, 85.2, 37.9] },
          { category: 'BER', values: [94.0, 86.6, 81.5, 8.7, 93.2, 45.9] },
          { category: 'BR', values: [85.0, 76.6, 71.5, 3.7, 83.2, 35.9] },
          { category: 'CR', values: [90.0, 82.6, 77.5, 6.7, 89.2, 41.9] },
          { category: 'ER', values: [86.0, 77.6, 72.5, 4.7, 84.2, 36.9] },
          { category: 'GAR', values: [95.0, 87.6, 82.5, 9.7, 94.2, 46.9] },
          { category: 'NER', values: [93.0, 85.6, 80.5, 8.7, 92.2, 44.9] },
          { category: 'NR', values: [89.0, 81.6, 76.5, 5.7, 88.2, 40.9] },
          { category: 'OR', values: [91.0, 83.6, 78.5, 7.7, 90.2, 42.9] },
          { category: 'UER', values: [94.0, 86.6, 81.5, 9.7, 93.2, 45.9] },
          { category: 'UWR', values: [88.0, 80.6, 75.5, 5.7, 87.2, 39.9] },
          { category: 'VR', values: [87.0, 79.6, 74.5, 4.7, 86.2, 38.9] },
          { category: 'WNR', values: [86.0, 78.6, 73.5, 3.7, 85.2, 37.9] },
          { category: 'WR', values: [85.0, 77.6, 72.5, 2.7, 84.2, 36.9] }
        ];
      
      case 'ward':
        return [
          { category: 'Medical Ward', values: [89.0, 81.6, 76.5, 5.7, 88.2, 40.9] },
          { category: 'Surgical Ward', values: [93.0, 85.6, 80.5, 8.7, 92.2, 44.9] },
          { category: 'ICU', values: [96.0, 88.6, 83.5, 10.7, 95.2, 47.9] },
          { category: 'Pediatric Ward', values: [87.0, 79.6, 74.5, 4.7, 86.2, 38.9] },
          { category: 'Emergency Dept', values: [84.0, 76.6, 71.5, 2.7, 83.2, 35.9] }
        ];
      
      case 'sex':
        return [
          { category: 'Female', values: [91.5, 83.1, 78.0, 7.2, 89.7, 42.4] },
          { category: 'Male', values: [90.5, 82.1, 77.0, 6.2, 88.7, 41.4] },
          { category: 'Unknown', values: [89.0, 81.1, 76.0, 5.7, 87.7, 40.4] }
        ];
      
      case 'ageGroup':
        return [
          { category: 'Neonates', values: [93.0, 85.1, 80.0, 8.2, 91.7, 44.4] },
          { category: 'Under 5', values: [91.5, 83.1, 78.0, 7.2, 89.7, 42.4] },
          { category: '15-64', values: [89.5, 81.1, 76.0, 5.7, 87.7, 40.4] },
          { category: '65+', values: [92.0, 84.1, 79.0, 7.7, 90.7, 43.4] }
        ];

      case 'hospital':
        return [
          { category: 'Komfo Anokye TH', values: [91.0, 82.6, 77.5, 6.7, 89.2, 41.9] },
          { category: 'Korle-Bu TH', values: [91.0, 82.6, 77.5, 6.7, 89.2, 41.9] },
          { category: 'Cape Coast TH', values: [91.0, 82.6, 77.5, 6.7, 89.2, 41.9] },
          { category: 'Ho TH', values: [91.0, 82.6, 77.5, 6.7, 89.2, 41.9] },
          { category: 'Tamale TH', values: [91.0, 82.6, 77.5, 6.7, 89.2, 41.9] }
        ];
      
      default:
        return [];
    }
  };

  const viewByOptions = [
    { value: 'region', label: 'by Region' },
    { value: 'ward', label: 'by Ward' },
    { value: 'sex', label: 'by Sex' },
    { value: 'ageGroup', label: 'by Age Group' },
    { value: 'hospital', label: 'by Hospital' }
  ];

  const data = getViewByData();

  // Color scale function for compliance rates
  const getHeatmapColor = (value: number) => {
    if (value >= 80) return '#16a34a'; // Green - Excellent
    if (value >= 60) return '#f59e0b'; // Yellow - Good  
    if (value >= 40) return '#ea580c'; // Orange - Fair
    return '#dc2626'; // Red - Poor
  };

  const getComplianceLevel = (value: number) => {
    if (value >= 80) return 'Excellent compliance';
    if (value >= 60) return 'Good compliance';
    if (value >= 40) return 'Fair compliance';
    return 'Poor compliance';
  };

  // Quality indicator descriptions
  const qualityDescriptions = {
    'Reason in Notes': 'Percentage of prescriptions with documented clinical indication and rationale for antimicrobial therapy',
    'Guideline Compliant': 'Prescriptions following local hospital guidelines or international standards (WHO, IDSA)',
    'Culture Taken': 'Infections where microbiological samples were collected before starting treatment',
    'Directed Therapy': 'Treatment modified or confirmed based on culture and sensitivity results',
    'Biomarker Used': 'Prescribing decisions guided by biomarkers such as procalcitonin or C-reactive protein',
    'Review Date': 'Prescriptions with documented review dates or planned stop/reassessment dates'
  };

  return (
    <Card className="border border-gray-200">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <CardTitle className="text-lg font-medium">
              Quality Prescribing Indicators Heatmap
            </CardTitle>
            <Select value={viewBy} onValueChange={setViewBy}>
              <SelectTrigger className="w-[140px] text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {viewByOptions.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
            onClick={() => {
              console.log('Download Quality Heatmap chart data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Quality Assessment Indicators Heatmap {viewByOptions.find(o => o.value === viewBy)?.label} • Color intensity shows compliance rates
        </p>
        
        {/* Filter Tool */}
        <div className="mt-4 bg-gray-50 rounded-lg p-4 border">
          <div className="flex items-center gap-4">
            <h3 className="font-semibold text-gray-900 text-sm">Filter Quality Data:</h3>
            
            {/* Filter Type */}
            <div className="flex-1">
              <Select value={regionFilterType} onValueChange={setRegionFilterType}>
                <SelectTrigger className="w-full text-sm">
                  <SelectValue placeholder="Select filter type..." />
                </SelectTrigger>
                <SelectContent>
                  {filterTypeOptions?.map(option => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Filter Value */}
            <div className="flex-1">
              <Select 
                value={regionFilterValue} 
                onValueChange={setRegionFilterValue}
                disabled={!regionFilterType}
              >
                <SelectTrigger className="w-full text-sm">
                  <SelectValue placeholder={regionFilterType ? "Select value..." : "Select type first"} />
                </SelectTrigger>
                <SelectContent>
                  {getFilterValueOptions?.(regionFilterType)?.map(option => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Add Filter Button */}
            <button
              onClick={regionFilterHelpers?.addFilter}
              disabled={!regionFilterType || !regionFilterValue}
              className="px-4 py-2 bg-gray-600 text-white rounded text-sm font-medium disabled:bg-gray-300 disabled:cursor-not-allowed hover:bg-gray-700 transition-colors whitespace-nowrap"
            >
              Add Filter
            </button>
          </div>
        </div>
        
        {/* Active Filters Display */}
        {regionActiveFilters && regionActiveFilters.length > 0 && (
          <div className="mt-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-gray-700">
                Active Filters ({regionActiveFilters.length})
              </span>
              <button
                onClick={regionFilterHelpers?.clearAllFilters}
                className="text-sm text-blue-600 hover:text-blue-800 underline"
              >
                Clear All
              </button>
            </div>

            {/* Filter Tags */}
            <div className="flex flex-wrap gap-2">
              {regionActiveFilters?.map((filter, index) => (
                <div
                  key={index}
                  className="inline-flex items-center gap-1.5 bg-gray-100 text-gray-800 px-2.5 py-1 rounded-full text-xs font-medium"
                >
                  <span>{filter.label}</span>
                  <button
                    onClick={() => regionFilterHelpers.removeFilter(index)}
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
      
      <CardContent className="pt-[0px] pr-[24px] pb-[20px] pl-[24px]">
        {/* Heatmap Grid */}
          <div className="min-w-[800px]">
            {/* Header row with quality indicators */}
            <div className="flex border-b border-gray-300">
              <div className="w-32 p-2 font-medium text-sm bg-gray-50 border-r border-gray-300">
                {(() => {
                  switch (viewBy) {
                    case 'region': return 'Region';
                    case 'ward': return 'Ward/Unit';
                    case 'sex': return 'Sex';
                    case 'ageGroup': return 'Age Group';
                    case 'hospital': return 'Hospital';
                    default: return 'Category';
                  }
                })()}
              </div>
              {qualityIndicators.map((indicator, index) => (
                <div key={indicator} className="flex-1 min-w-[120px] p-2 font-medium text-xs text-center bg-gray-50 border-r border-gray-300 last:border-r-0">
                  {indicator}
                </div>
              ))}
            </div>

            {/* Data rows */}
            {data.map((row, rowIndex) => (
              <div key={row.category} className="flex border-b border-gray-200 last:border-b-0">
                <div className="w-32 text-sm font-medium bg-gray-50 border-r border-gray-300 flex items-center p-[8px]">
                  {row.category}
                </div>
                {row.values.map((value, colIndex) => (
                  <div
                    key={`${rowIndex}-${colIndex}`}
                    className="flex-1 min-w-[120px] p-2 border-r border-gray-200 last:border-r-0 relative group cursor-pointer flex items-center justify-center"
                    style={{ backgroundColor: `${getHeatmapColor(value)}20` }}
                  >
                    <span className="text-sm font-medium" style={{ color: getHeatmapColor(value) }}>
                      {value}%
                    </span>
                    
                    {/* Tooltip on hover */}
                    <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                      <div className="absolute top-full left-1/2 transform -translate-x-1/2 mt-2">
                        <div className="bg-white border border-gray-200 rounded-md shadow-lg p-3 min-w-[300px]">
                          <div className="text-gray-900 font-medium mb-1">
                            {qualityIndicators[colIndex]} - {row.category}
                          </div>
                          <div className="text-gray-600 text-sm mb-2">
                            <span 
                              className="font-medium text-sm"
                              style={{ color: getHeatmapColor(value) }}
                            >
                              {value}% compliance rate ({getComplianceLevel(value)})
                            </span>
                          </div>
                          <div className="text-gray-500 text-xs mb-2">
                            {qualityDescriptions[qualityIndicators[colIndex] as keyof typeof qualityDescriptions]}
                          </div>
                          <div className="text-gray-500 text-xs">
                            Target: ≥80% for optimal quality
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>

        {/* Color Scale Legend */}
        <div className="border-t border-gray-200 pt-4">
          <h3 className="text-sm font-medium text-gray-900 mb-4 text-left">Compliance Rate Scale</h3>
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded" style={{ backgroundColor: '#dc2626' }}></div>
              <span className="text-sm text-gray-700">Poor ({String.fromCharCode(60)}40%)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded" style={{ backgroundColor: '#ea580c' }}></div>
              <span className="text-sm text-gray-700">Fair (40-59%)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded" style={{ backgroundColor: '#f59e0b' }}></div>
              <span className="text-sm text-gray-700">Good (60-79%)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded" style={{ backgroundColor: '#16a34a' }}></div>
              <span className="text-sm text-gray-700">Excellent ({String.fromCharCode(8805)}80%)</span>
            </div>
          </div>
        </div>
        
        {/* Footnote */}
        <div className="mt-4 pt-4 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            PPS data; excludes topical antibacterials and anti-TB drugs. Color intensity represents compliance rates for each quality indicator.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}