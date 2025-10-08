import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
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

interface AMU_Human_Quality_ViewByProps {
  regionFilterType?: string;
  setRegionFilterType?: (value: string) => void;
  regionFilterValue?: string;
  setRegionFilterValue?: (value: string) => void;
  regionActiveFilters?: ActiveFilter[];
  regionFilterHelpers?: FilterHelpers;
  filterTypeOptions?: FilterOption[];
  getFilterValueOptions?: (type: string) => FilterOption[];
}

export function AMU_Human_Quality_ViewBy({
  regionFilterType = '',
  setRegionFilterType = () => {},
  regionFilterValue = '',
  setRegionFilterValue = () => {},
  regionActiveFilters = [],
  regionFilterHelpers = { addFilter: () => {}, removeFilter: () => {}, clearAllFilters: () => {} },
  filterTypeOptions = [],
  getFilterValueOptions = () => []
}: AMU_Human_Quality_ViewByProps) {
  const [viewBy, setViewBy] = useState('region');
  
  // Quality indicator color definitions
  const QUALITY_COLORS = {
    "Reason in Notes": "#3b82f6", // blue
    "Guideline Compliant": "#059669", // green
    "Culture Taken": "#dc2626", // red
    "Directed Therapy": "#7c3aed", // purple
    "Biomarker Used": "#ea580c", // orange
    "Review Date": "#0891b2" // cyan
  };

  // Generate mock data based on view selection
  const getViewByData = () => {
    switch (viewBy) {
      case 'region':
        return [
          { 
            category: 'AFR',
            'Reason in Notes': 88.0, 'Guideline Compliant': 80.6, 'Culture Taken': 75.5, 
            'Directed Therapy': 5.7, 'Biomarker Used': 87.2, 'Review Date': 39.9
          },
          {
            category: 'ASR', 
            'Reason in Notes': 92.0, 'Guideline Compliant': 84.6, 'Culture Taken': 79.5, 
            'Directed Therapy': 7.7, 'Biomarker Used': 91.2, 'Review Date': 43.9
          },
          {
            category: 'BAR',
            'Reason in Notes': 87.0, 'Guideline Compliant': 78.6, 'Culture Taken': 73.5, 
            'Directed Therapy': 4.7, 'Biomarker Used': 85.2, 'Review Date': 37.9
          },
          {
            category: 'BER',
            'Reason in Notes': 94.0, 'Guideline Compliant': 86.6, 'Culture Taken': 81.5, 
            'Directed Therapy': 8.7, 'Biomarker Used': 93.2, 'Review Date': 45.9
          },
          {
            category: 'BR',
            'Reason in Notes': 85.0, 'Guideline Compliant': 76.6, 'Culture Taken': 71.5, 
            'Directed Therapy': 3.7, 'Biomarker Used': 83.2, 'Review Date': 35.9
          },
          {
            category: 'CR',
            'Reason in Notes': 90.0, 'Guideline Compliant': 82.6, 'Culture Taken': 77.5, 
            'Directed Therapy': 6.7, 'Biomarker Used': 89.2, 'Review Date': 41.9
          },
          {
            category: 'ER',
            'Reason in Notes': 86.0, 'Guideline Compliant': 77.6, 'Culture Taken': 72.5, 
            'Directed Therapy': 4.7, 'Biomarker Used': 84.2, 'Review Date': 36.9
          },
          { 
            category: 'GAR',
            'Reason in Notes': 95.0, 'Guideline Compliant': 87.6, 'Culture Taken': 82.5, 
            'Directed Therapy': 9.7, 'Biomarker Used': 94.2, 'Review Date': 46.9
          },
          {
            category: 'NER',
            'Reason in Notes': 93.0, 'Guideline Compliant': 85.6, 'Culture Taken': 80.5, 
            'Directed Therapy': 8.7, 'Biomarker Used': 92.2, 'Review Date': 44.9
          },
          {
            category: 'NR', 
            'Reason in Notes': 89.0, 'Guideline Compliant': 81.6, 'Culture Taken': 76.5, 
            'Directed Therapy': 5.7, 'Biomarker Used': 88.2, 'Review Date': 40.9
          },
          {
            category: 'OR',
            'Reason in Notes': 91.0, 'Guideline Compliant': 83.6, 'Culture Taken': 78.5, 
            'Directed Therapy': 7.7, 'Biomarker Used': 90.2, 'Review Date': 42.9
          },
          {
            category: 'UER',
            'Reason in Notes': 94.0, 'Guideline Compliant': 86.6, 'Culture Taken': 81.5, 
            'Directed Therapy': 9.7, 'Biomarker Used': 93.2, 'Review Date': 45.9
          },
          {
            category: 'UWR',
            'Reason in Notes': 88.0, 'Guideline Compliant': 80.6, 'Culture Taken': 75.5, 
            'Directed Therapy': 5.7, 'Biomarker Used': 87.2, 'Review Date': 39.9
          },
          {
            category: 'VR',
            'Reason in Notes': 87.0, 'Guideline Compliant': 79.6, 'Culture Taken': 74.5, 
            'Directed Therapy': 4.7, 'Biomarker Used': 86.2, 'Review Date': 38.9
          },
          {
            category: 'WNR',
            'Reason in Notes': 86.0, 'Guideline Compliant': 78.6, 'Culture Taken': 73.5, 
            'Directed Therapy': 3.7, 'Biomarker Used': 85.2, 'Review Date': 37.9
          },
          {
            category: 'WR',
            'Reason in Notes': 85.0, 'Guideline Compliant': 77.6, 'Culture Taken': 72.5, 
            'Directed Therapy': 2.7, 'Biomarker Used': 84.2, 'Review Date': 36.9
          }
        ];
      
      case 'ward':
        return [
          {
            category: 'Medical Ward',
            'Reason in Notes': 89.0, 'Guideline Compliant': 81.6, 'Culture Taken': 76.5, 
            'Directed Therapy': 5.7, 'Biomarker Used': 88.2, 'Review Date': 40.9
          },
          {
            category: 'Surgical Ward', 
            'Reason in Notes': 93.0, 'Guideline Compliant': 85.6, 'Culture Taken': 80.5, 
            'Directed Therapy': 8.7, 'Biomarker Used': 92.2, 'Review Date': 44.9
          },
          {
            category: 'ICU',
            'Reason in Notes': 96.0, 'Guideline Compliant': 88.6, 'Culture Taken': 83.5, 
            'Directed Therapy': 10.7, 'Biomarker Used': 95.2, 'Review Date': 47.9
          },
          {
            category: 'Pediatric Ward',
            'Reason in Notes': 87.0, 'Guideline Compliant': 79.6, 'Culture Taken': 74.5, 
            'Directed Therapy': 4.7, 'Biomarker Used': 86.2, 'Review Date': 38.9
          },
          {
            category: 'Emergency Dept',
            'Reason in Notes': 84.0, 'Guideline Compliant': 76.6, 'Culture Taken': 71.5, 
            'Directed Therapy': 2.7, 'Biomarker Used': 83.2, 'Review Date': 35.9
          }
        ];
      
      case 'sex':
        return [
          {
            category: 'Female',
            'Reason in Notes': 91.5, 'Guideline Compliant': 83.1, 'Culture Taken': 78.0, 
            'Directed Therapy': 7.2, 'Biomarker Used': 89.7, 'Review Date': 42.4
          },
          {
            category: 'Male',
            'Reason in Notes': 90.5, 'Guideline Compliant': 82.1, 'Culture Taken': 77.0, 
            'Directed Therapy': 6.2, 'Biomarker Used': 88.7, 'Review Date': 41.4
          },
          {
            category: 'Unknown',
            'Reason in Notes': 89.0, 'Guideline Compliant': 81.1, 'Culture Taken': 76.0, 
            'Directed Therapy': 5.7, 'Biomarker Used': 87.7, 'Review Date': 40.4
          }
        ];
      
      case 'ageGroup':
        return [
          {
            category: 'Neonates',
            'Reason in Notes': 93.0, 'Guideline Compliant': 85.1, 'Culture Taken': 80.0, 
            'Directed Therapy': 8.2, 'Biomarker Used': 91.7, 'Review Date': 44.4
          },
          {
            category: 'Under 5',
            'Reason in Notes': 91.5, 'Guideline Compliant': 83.1, 'Culture Taken': 78.0, 
            'Directed Therapy': 7.2, 'Biomarker Used': 89.7, 'Review Date': 42.4
          },
          {
            category: '15-64',
            'Reason in Notes': 89.5, 'Guideline Compliant': 81.1, 'Culture Taken': 76.0, 
            'Directed Therapy': 5.7, 'Biomarker Used': 87.7, 'Review Date': 40.4
          },
          {
            category: '65+',
            'Reason in Notes': 92.0, 'Guideline Compliant': 84.1, 'Culture Taken': 79.0, 
            'Directed Therapy': 7.7, 'Biomarker Used': 90.7, 'Review Date': 43.4
          }
        ];

      case 'hospital':
        return [
          {
            category: 'Komfo Anokye TH',
            'Reason in Notes': 91.0, 'Guideline Compliant': 82.6, 'Culture Taken': 77.5, 
            'Directed Therapy': 6.7, 'Biomarker Used': 89.2, 'Review Date': 41.9
          },
          {
            category: 'Korle-Bu TH',
            'Reason in Notes': 91.0, 'Guideline Compliant': 82.6, 'Culture Taken': 77.5, 
            'Directed Therapy': 6.7, 'Biomarker Used': 89.2, 'Review Date': 41.9
          },
          {
            category: 'Cape Coast TH',
            'Reason in Notes': 91.0, 'Guideline Compliant': 82.6, 'Culture Taken': 77.5, 
            'Directed Therapy': 6.7, 'Biomarker Used': 89.2, 'Review Date': 41.9
          },
          {
            category: 'Ho TH',
            'Reason in Notes': 91.0, 'Guideline Compliant': 82.6, 'Culture Taken': 77.5, 
            'Directed Therapy': 6.7, 'Biomarker Used': 89.2, 'Review Date': 41.9
          },
          {
            category: 'Tamale TH',
            'Reason in Notes': 91.0, 'Guideline Compliant': 82.6, 'Culture Taken': 77.5, 
            'Directed Therapy': 6.7, 'Biomarker Used': 89.2, 'Review Date': 41.9
          }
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
  
  // Get all unique quality indicators for consistent rendering
  const allQualityIndicators = ['Reason in Notes', 'Guideline Compliant', 'Culture Taken', 'Directed Therapy', 'Biomarker Used', 'Review Date'];

  // Quality indicator descriptions
  const qualityDescriptions = {
    'Reason in Notes': 'Percentage of prescriptions with documented clinical indication and rationale for antimicrobial therapy',
    'Guideline Compliant': 'Prescriptions following local hospital guidelines or international standards (WHO, IDSA)',
    'Culture Taken': 'Infections where microbiological samples were collected before starting treatment',
    'Directed Therapy': 'Treatment modified or confirmed based on culture and sensitivity results',
    'Biomarker Used': 'Prescribing decisions guided by biomarkers such as procalcitonin or C-reactive protein',
    'Review Date': 'Prescriptions with documented review dates or planned stop/reassessment dates'
  };

  const getComplianceLevel = (value: number) => {
    if (value >= 80) return 'Excellent compliance';
    if (value >= 60) return 'Good compliance';
    if (value >= 40) return 'Fair compliance';
    return 'Poor compliance';
  };

  return (
    <Card className="border border-gray-200">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <CardTitle className="text-lg font-medium">
              Quality Prescribing Indicators Profile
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
              console.log('Download Quality ViewBy chart data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Quality Assessment Indicators for Antimicrobial Prescribing {viewByOptions.find(o => o.value === viewBy)?.label}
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
        {/* Chart Area */}
        <div className="w-full h-96 mb-[15px] mt-[0px] mr-[0px] ml-[0px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{
                top: 20,
                right: 30,
                left: 20,
                bottom: 5,
              }}
              barCategoryGap="15%"
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis 
                dataKey="category" 
                tick={{ fontSize: 12 }}
                angle={viewBy === 'hospital' ? -45 : 0}
                textAnchor={viewBy === 'hospital' ? 'end' : 'middle'}
                height={viewBy === 'hospital' ? 80 : 60}
                label={{ 
                  value: (() => {
                    switch (viewBy) {
                      case 'region': return 'Region';
                      case 'ward': return 'Ward/Unit';
                      case 'sex': return 'Sex';
                      case 'ageGroup': return 'Age Group';
                      case 'hospital': return 'Hospital';
                      default: return 'Category';
                    }
                  })(),
                  position: 'insideBottom',
                  offset: 0,
                  style: { textAnchor: 'middle', fontSize: '12px', fontWeight: 'bold' }
                }}
              />
              <YAxis 
                tick={{ fontSize: 12 }}
                domain={[0, 100]}
                ticks={[0, 20, 40, 60, 80, 100]}
                tickFormatter={(value) => `${value}%`}
                label={{ 
                  value: 'Compliance Rate (%)', 
                  angle: -90, 
                  position: 'insideLeft',
                  style: { textAnchor: 'middle', fontSize: '12px', fontWeight: 'bold' }
                }}
              />
              <Tooltip 
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length > 0) {
                    const hoveredSegment = payload[0];
                    
                    if (hoveredSegment && hoveredSegment.value > 0) {
                      const qualityIndicator = hoveredSegment.dataKey;
                      const percentage = hoveredSegment.value.toFixed(1);
                      const color = QUALITY_COLORS[qualityIndicator as keyof typeof QUALITY_COLORS];
                      const description = qualityDescriptions[qualityIndicator as keyof typeof qualityDescriptions];
                      const level = getComplianceLevel(hoveredSegment.value);
                      
                      return (
                        <div className="bg-white border border-gray-200 rounded-md shadow-lg p-3 min-w-[300px]">
                          <div className="flex items-center gap-2 mb-2">
                            <div 
                              className="w-3 h-3 rounded-full flex-shrink-0" 
                              style={{ backgroundColor: color || "#6b7280" }}
                            />
                            <div className="font-medium text-sm text-gray-900">
                              {qualityIndicator}
                            </div>
                          </div>
                          <div className="text-gray-600 text-sm mb-2">
                            <span 
                              className="font-medium text-sm"
                              style={{ color: color || "#6b7280" }}
                            >
                              {percentage}% compliance rate ({level})
                            </span>
                          </div>
                          <div className="text-gray-500 text-xs mb-2">
                            {description}
                          </div>
                          <div className="text-gray-500 text-xs">
                            Category: {label} • Target: ≥80% for optimal quality
                          </div>
                        </div>
                      );
                    }
                  }
                  return null;
                }}
              />
              
              {/* Render clustered bars for each quality indicator */}
              {allQualityIndicators.map((qualityIndicator) => (
                <Bar
                  key={qualityIndicator}
                  dataKey={qualityIndicator}
                  fill={QUALITY_COLORS[qualityIndicator as keyof typeof QUALITY_COLORS] || "#6b7280"}
                  cursor="pointer"
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Legend - Two Rows */}
        <div className="border-t border-gray-200 pt-4">
          <h3 className="text-sm font-medium text-gray-900 mb-4 text-left">Quality Prescribing Indicators</h3>
          <div className="grid grid-cols-3 gap-x-8 gap-y-2">
            {allQualityIndicators.map((qualityIndicator) => {
              const color = QUALITY_COLORS[qualityIndicator as keyof typeof QUALITY_COLORS];
              
              return (
                <div key={qualityIndicator} className="flex items-center gap-2">
                  <div 
                    className="w-3 h-3 rounded-full flex-shrink-0" 
                    style={{ backgroundColor: color || "#6b7280" }}
                  ></div>
                  <span className="text-gray-700 text-sm">
                    {qualityIndicator}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        
        {/* Footnote */}
        <div className="mt-4 pt-4 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            PPS data; excludes topical antibacterials and anti-TB drugs. Bars show clustered compliance rates for each quality indicator.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}