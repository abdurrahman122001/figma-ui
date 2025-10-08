import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Tooltip as TooltipComponent, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { Download, Users } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';
import { projectId, publicAnonKey } from '../utils/supabase/info';

interface IncidenceData {
  category: string;
  total: number;
  mdrCases: number;
  incidenceRate: number; // Rate per 1000 admissions
}

interface MDRIncidenceDemographicsProps {
  activeFilters: Array<{ column: string; value: string; label: string }>;
}

export function MDRIncidenceDemographics({ activeFilters }: MDRIncidenceDemographicsProps) {
  const [incidenceData, setIncidenceData] = useState<IncidenceData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDemographic, setSelectedDemographic] = useState('SEX');

  const demographicOptions = [
    { value: 'SEX', label: 'Sex' },
    { value: 'AGE_CAT', label: 'Age Category' },
    { value: 'INSTITUT', label: 'Institution' },
    { value: 'WARD', label: 'Ward' },
    { value: 'WARD_TYPE', label: 'Ward Type' },
    { value: 'PAT_TYPE', label: 'Patient Type' },
    { value: 'SPEC_TYPE', label: 'Specimen Type' },
    { value: 'YEAR_SPEC', label: 'Year' }
  ];

  const fetchIncidenceData = async () => {
    try {
      setLoading(true);
      setError(null);

      console.log('Fetching MDR incidence data with demographic:', selectedDemographic);
      console.log('Active filters:', activeFilters);

      // Build query parameters
      const params = new URLSearchParams({
        groupBy: selectedDemographic
      });

      // Add active filters
      activeFilters.forEach(filter => {
        params.append(filter.column, filter.value);
      });

      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-2267887d/mdr-incidence-demographics?${params.toString()}`,
        {
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      console.log('MDR incidence response:', result);

      if (result.success && result.data?.incidenceRates) {
        setIncidenceData(result.data.incidenceRates);
      } else {
        throw new Error(result.error || 'No incidence data received');
      }

    } catch (err) {
      console.error('Error fetching MDR incidence data:', err);
      setError(`Failed to load MDR incidence data: ${err.message}`);
      setIncidenceData([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncidenceData();
  }, [selectedDemographic, activeFilters]);

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
          <p className="font-medium">{`${label}`}</p>
          <p className="text-red-600">
            <span className="font-medium">MDR Cases:</span> {data.mdrCases.toLocaleString()}
          </p>
          <p className="text-gray-600">
            <span className="font-medium">Total Isolates:</span> {data.total.toLocaleString()}
          </p>
          <p className="text-blue-600">
            <span className="font-medium">Incidence Rate:</span> {data.incidenceRate.toFixed(1)} per 1000 admissions
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <Card className="border border-gray-200">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-medium flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-600" />
            MDRO Incidence by Demographics
          </CardTitle>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
              onClick={() => {
                console.log('Download MDR incidence data');
                // TODO: Implement download functionality
              }}
            >
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-600">
            Multi-drug resistant organism incidence rates per 1000 admissions across demographic groups • 
            {activeFilters.length > 0 ? (
              <span className="font-medium text-blue-600 ml-1">
                Filtered ({activeFilters.length} filter{activeFilters.length === 1 ? '' : 's'})
              </span>
            ) : (
              <span className="text-gray-700 ml-1">All records</span>
            )}
            {loading && (
              <span className="ml-2 text-gray-500 italic">
                (Updating...)
              </span>
            )}
          </p>
          
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600">Group by:</span>
            <div className="w-40">
              <SearchableSelect
                value={selectedDemographic}
                onValueChange={setSelectedDemographic}
                options={demographicOptions}
                placeholder="Select demographic..."
                className="w-full text-sm"
              />
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0 pr-6 pb-8 pl-6">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
            <p className="text-red-700 text-sm">
              <strong>⚠️ Data Error:</strong> {error}
            </p>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center h-[400px]">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
              <p className="text-gray-600">Loading MDRO incidence data...</p>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Bar Chart */}
            {(() => {
              // Calculate the maximum value from the data and round up to the next multiple of 50 for better scale
              const maxDataValue = Math.max(...incidenceData.map(item => item.incidenceRate));
              const maxYAxis = Math.ceil(maxDataValue / 50) * 50;
              
              return (
                <ResponsiveContainer width="100%" height={400}>
              <BarChart
                data={incidenceData}
                margin={{ top: 5, right: 30, left: 5, bottom: 80 }}
              >
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis 
                  dataKey="category" 
                  type="category"
                  angle={-45}
                  textAnchor="end"
                  height={20}
                  interval={0}
                  tickFormatter={(value) => value?.substring(0, 12)}
                />
                <YAxis 
                  type="number" 
                  domain={[0, maxYAxis]}
                  tickFormatter={(value) => `${value.toFixed(0)}`}
                  tickCount={8}
                  label={{ value: 'Rate per 1000 admissions', angle: -90, position: 'insideLeft' }}
                />
                <Tooltip content={<CustomTooltip />} />
                <Bar 
                  dataKey="incidenceRate" 
                  fill="#dc2626"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
              );
            })()}

            {/* Summary Stats */}
            <div className="grid grid-cols-3 gap-4 p-[0px] border-t border-gray-200">
              <div className="text-center">
                <div className="text-2xl font-bold text-gray-900">
                  {incidenceData.reduce((sum, item) => sum + item.total, 0).toLocaleString()}
                </div>
                <div className="text-sm text-gray-600">Total Isolates</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-red-600">
                  {incidenceData.reduce((sum, item) => sum + item.mdrCases, 0).toLocaleString()}
                </div>
                <div className="text-sm text-gray-600">MDR Cases</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-blue-600">
                  {incidenceData.length > 0 
                    ? ((incidenceData.reduce((sum, item) => sum + item.mdrCases, 0) / 
                        incidenceData.reduce((sum, item) => sum + item.total, 0)) * 1000).toFixed(1)
                    : '0.0'
                  }
                </div>
                <div className="text-sm text-gray-600">Overall Rate per 1000</div>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            MDRO incidence rates per 1000 admissions from AMR surveillance database. Higher rates indicate increased multi-drug resistance burden in specific demographic groups.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}