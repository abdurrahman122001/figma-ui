import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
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

interface AMU_Human_AWARE_ViewByProps {
  regionFilterType?: string;
  setRegionFilterType?: (value: string) => void;
  regionFilterValue?: string;
  setRegionFilterValue?: (value: string) => void;
  regionActiveFilters?: ActiveFilter[];
  regionFilterHelpers?: FilterHelpers;
  filterTypeOptions?: FilterOption[];
  getFilterValueOptions?: (type: string) => FilterOption[];
}

export function AMU_Human_AWARE_ViewBy({
  regionFilterType = '',
  setRegionFilterType = () => {},
  regionFilterValue = '',
  setRegionFilterValue = () => {},
  regionActiveFilters = [],
  regionFilterHelpers = { addFilter: () => {}, removeFilter: () => {}, clearAllFilters: () => {} },
  filterTypeOptions = [],
  getFilterValueOptions = () => []
}: AMU_Human_AWARE_ViewByProps) {
  const [viewBy, setViewBy] = useState('facility');
  
  // AWaRe color definitions - same as main donut component
  const AWARE_COLORS = {
    "Access": "#22c55e", // green
    "Watch": "#f59e0b",  // amber
    "Reserve": "#ef4444" // red
  };

  // Generate data based on view selection using same data as MainDonut
  const getViewByData = () => {
    switch (viewBy) {
      case 'facility':
        return [
          { 
            category: 'Eastern Regional Hospital',
            Access: 69.8, Watch: 30.2, Reserve: 0.0
          },
          {
            category: 'Korle-Bu Teaching Hospital', 
            Access: 54.9, Watch: 44.8, Reserve: 0.3
          }
        ];

      case 'mainDepartment':
        return [
          {
            category: 'Adult',
            Access: 56.7, Watch: 43.2, Reserve: 0.1
          },
          {
            category: 'Paediatric',
            Access: 64.6, Watch: 35.0, Reserve: 0.4
          }
        ];

      case 'subDepartment':
        return [
          {
            category: 'AHDU',
            Access: 0.0, Watch: 100.0, Reserve: 0.0
          },
          {
            category: 'AICU',
            Access: 36.4, Watch: 63.6, Reserve: 0.0
          },
          {
            category: 'AMW',
            Access: 50.0, Watch: 49.7, Reserve: 0.3
          },
          {
            category: 'ASW',
            Access: 64.4, Watch: 35.6, Reserve: 0.0
          },
          {
            category: 'HO-PMW',
            Access: 48.0, Watch: 52.0, Reserve: 0.0
          }
        ];

      case 'sex':
        return [
          {
            category: 'Female',
            Access: 64.4, Watch: 35.6, Reserve: 0.0
          },
          {
            category: 'Male',
            Access: 50.8, Watch: 48.7, Reserve: 0.5
          }
        ];
      
      default:
        return [];
    }
  };

  const viewByOptions = [
    { value: 'facility', label: 'by Facility' },
    { value: 'mainDepartment', label: 'by Main Department' },
    { value: 'subDepartment', label: 'by Sub Department' },
    { value: 'sex', label: 'by Sex' }
  ];

  const data = getViewByData();
  
  // Get all unique AWaRe categories from data for consistent rendering
  const allAwareCategories = ['Access', 'Watch', 'Reserve'];

  // Custom tooltip
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length > 0) {
      const hoveredSegment = payload[payload.length - 1];
      
      if (hoveredSegment && hoveredSegment.value > 0) {
        const awareCategory = hoveredSegment.dataKey;
        const percentage = hoveredSegment.value.toFixed(1);
        
        // Calculate estimated prescription count
        const estimatedPrescriptions = Math.round((hoveredSegment.value * 252) / 10);
        
        return (
          <div className="bg-white border border-gray-200 rounded-md shadow-lg p-3 min-w-[200px]">
            <div className="text-black font-medium text-sm mb-1">
              {awareCategory} Antibiotics
            </div>
            <div className="text-gray-600 text-sm mb-1">
              {estimatedPrescriptions.toLocaleString()} prescriptions
            </div>
            <div className="text-cyan-600 font-medium text-sm">
              {percentage}% of {label}
            </div>
          </div>
        );
      }
    }
    return null;
  };

  return (
    <Card className="border border-gray-200">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <CardTitle className="text-lg font-medium">
              AWaRe Profile of Antimicrobial Use in Ghana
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
              console.log('Download AWaRe ViewBy chart data');
            }}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-sm text-gray-600 m-[0px]">
          Share of Systemic Antibacterial Prescriptions (J01) by WHO Access, Watch & Reserve Category {viewByOptions.find(o => o.value === viewBy)?.label}
        </p>
        
        {/* Filter Tool */}
        <div className="mt-4 bg-gray-50 rounded-lg p-4 border">
          <div className="flex items-center gap-4">
            <h3 className="font-semibold text-gray-900 text-sm">Filter AWaRe Data:</h3>
            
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
              barCategoryGap="10%"
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis 
                dataKey="category" 
                tick={{ fontSize: 12 }}
                angle={viewBy === 'facility' ? -45 : 0}
                textAnchor={viewBy === 'facility' ? 'end' : 'middle'}
                height={viewBy === 'facility' ? 80 : 60}
                label={{ 
                  value: (() => {
                    switch (viewBy) {
                      case 'facility': return 'Facility';
                      case 'mainDepartment': return 'Main Department';
                      case 'subDepartment': return 'Sub Department';
                      case 'sex': return 'Sex';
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
                ticks={[0, 25, 50, 75, 100]}
                tickFormatter={(value) => `${value}%`}
                label={{ 
                  value: 'Share of Prescriptions (%)', 
                  angle: -90, 
                  position: 'insideLeft',
                  style: { textAnchor: 'middle', fontSize: '12px', fontWeight: 'bold' }
                }}
              />
              <Tooltip 
                shared={false}
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length > 0) {
                    const hoveredSegment = payload[0];
                    
                    if (hoveredSegment && hoveredSegment.value > 0) {
                      const awareCategory = hoveredSegment.dataKey;
                      const percentage = hoveredSegment.value.toFixed(1);
                      const color = AWARE_COLORS[awareCategory as keyof typeof AWARE_COLORS];
                      
                      // Calculate estimated prescription count
                      const estimatedPrescriptions = Math.round((hoveredSegment.value * 252) / 10);
                      
                      return (
                        <div className="bg-white border border-gray-200 rounded-md shadow-lg p-3 min-w-[240px]">
                          <div className="flex items-center gap-2 mb-2">
                            <div 
                              className="w-3 h-3 rounded-full flex-shrink-0" 
                              style={{ backgroundColor: color || "#6b7280" }}
                            />
                            <div className="font-medium text-sm text-gray-900">
                              {awareCategory} Category
                            </div>
                          </div>
                          <div className="text-gray-900 font-medium text-sm mb-1">
                            {awareCategory === 'Access' && 'First-line antibiotics with good safety profile'}
                            {awareCategory === 'Watch' && 'Broader spectrum, higher resistance risk'}
                            {awareCategory === 'Reserve' && 'Last resort antibiotics for MDR infections'}
                          </div>
                          <div className="text-gray-600 text-sm mb-1">
                            {estimatedPrescriptions.toLocaleString()} prescriptions
                          </div>
                          <div className="font-medium text-sm" style={{ color: color || "#6b7280" }}>
                            {percentage}% of {label} total
                          </div>
                        </div>
                      );
                    }
                  }
                  return null;
                }}
              />
              
              {/* Render bars for each AWaRe category */}
              {allAwareCategories.map((awareCategory) => (
                <Bar
                  key={awareCategory}
                  dataKey={awareCategory}
                  stackId="aware"
                  fill={AWARE_COLORS[awareCategory as keyof typeof AWARE_COLORS] || "#6b7280"}
                  cursor="pointer"
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Legend - Single Row */}
        <div className="border-t border-gray-200 pt-4">
          <h3 className="text-sm font-medium text-gray-900 mb-4 text-left">WHO AWaRe Classification</h3>
          <div className="flex items-center gap-8">
            {allAwareCategories.map((awareCategory) => {
              const color = AWARE_COLORS[awareCategory as keyof typeof AWARE_COLORS];
              
              return (
                <div key={awareCategory} className="flex items-center gap-2">
                  <div 
                    className="w-3 h-3 rounded-full flex-shrink-0" 
                    style={{ backgroundColor: color || "#6b7280" }}
                  ></div>
                  <span className="text-gray-700 text-sm">
                    {awareCategory} Category
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        
        {/* Footnote */}
        <div className="mt-4 pt-4 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            PPS data; excludes topical antibacterials and anti-TB drugs. Bars show 100% stacked distribution.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}