import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import { createClient } from "jsr:@supabase/supabase-js@2.49.8";
const app = new Hono();

// Create Supabase client
const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
app.get("/make-server-2267887d/health", (c) => {
  console.log('Health check endpoint called');
  return c.json({ 
    status: "ok", 
    timestamp: new Date().toISOString(),
    message: "AMU Surveillance Server is running"
  });
});

// Test endpoint for debugging
app.get("/make-server-2267887d/test", (c) => {
  console.log('Test endpoint called');
  return c.json({ 
    message: "Test endpoint working",
    timestamp: new Date().toISOString()
  });
});

// Endpoint to create AMU patients table schema (for manual setup)
app.post("/make-server-2267887d/setup-amu-table", async (c) => {
  try {
    console.log('Setting up AMU patients table...');
    
    // Note: We can't create tables via Supabase client in edge functions
    // This endpoint returns the SQL that needs to be run manually
    const tableSQL = `
-- AMU Patients Table for Real Data Storage
CREATE TABLE IF NOT EXISTS amu_patients (
  id SERIAL PRIMARY KEY,
  patient_id VARCHAR(50) UNIQUE NOT NULL,
  hospital_code VARCHAR(50) NOT NULL,
  hospital_name VARCHAR(200) NOT NULL,
  ward VARCHAR(100),
  sex CHAR(1) CHECK (sex IN ('M', 'F')),
  age INTEGER CHECK (age >= 0 AND age <= 120),
  has_antibiotics BOOLEAN DEFAULT false,
  survey_date DATE DEFAULT CURRENT_DATE,
  region VARCHAR(100),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_amu_patients_hospital ON amu_patients(hospital_code);
CREATE INDEX IF NOT EXISTS idx_amu_patients_ward ON amu_patients(ward);
CREATE INDEX IF NOT EXISTS idx_amu_patients_sex ON amu_patients(sex);
CREATE INDEX IF NOT EXISTS idx_amu_patients_age ON amu_patients(age);
CREATE INDEX IF NOT EXISTS idx_amu_patients_antibiotics ON amu_patients(has_antibiotics);
CREATE INDEX IF NOT EXISTS idx_amu_patients_region ON amu_patients(region);
CREATE INDEX IF NOT EXISTS idx_amu_patients_survey_date ON amu_patients(survey_date);

-- Enable Row Level Security (RLS)
ALTER TABLE amu_patients ENABLE ROW LEVEL SECURITY;

-- Create policy to allow service role full access
CREATE POLICY "Service role can access all AMU patient data" ON amu_patients
  FOR ALL USING (auth.role() = 'service_role');

-- Create policy for authenticated users to read data
CREATE POLICY "Authenticated users can read AMU patient data" ON amu_patients
  FOR SELECT USING (auth.role() = 'authenticated');
`;

    return c.json({
      success: true,
      message: "AMU patients table setup SQL generated. Please run this SQL in your Supabase SQL Editor.",
      sql: tableSQL,
      instructions: [
        "1. Go to your Supabase dashboard",
        "2. Navigate to the SQL Editor",
        "3. Paste and run the provided SQL commands",
        "4. After running the SQL, call /amu-national endpoint to populate with sample data"
      ]
    });
  } catch (error) {
    console.error('Error generating table setup SQL:', error);
    return c.json({ error: error.message }, 500);
  }
});

// Check AMU_HH table availability
const checkAMUTable = async () => {
  try {
    console.log('Checking AMU_HH table availability...');
    
    const { data: existingDataHH, error: checkErrorHH } = await supabase
      .from('AMU_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorHH) {
      console.error('AMU_HH table not accessible:', checkErrorHH);
      throw new Error(`AMU_HH table not found: ${checkErrorHH.message}`);
    }
    
    console.log('AMU_HH table found and accessible');
    return { success: true, tableName: 'AMU_HH' };
  } catch (error) {
    console.error('Error accessing AMU_HH table:', error);
    throw error;
  }
};

// AMU National data endpoint - using only AMU_HH table
app.get("/make-server-2267887d/amu-national", async (c) => {
  try {
    console.log('AMU national endpoint called');
    
    // Check AMU_HH table
    const tableResult = await checkAMUTable();
    
    // Get total count from AMU_HH table
    const { count, error } = await supabase
      .from('AMU_HH')
      .select('*', { count: 'exact', head: true });
    
    if (error) {
      console.error('Error counting AMU_HH records:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Returning AMU national data from AMU_HH table: ${count} records`);
    return c.json({
      totalRecords: count || 0,
      message: `Data from AMU_HH table`,
      tableName: 'AMU_HH',
      dataSource: 'real_supabase_table',
      lastUpdated: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error fetching AMU national data:', error);
    return c.json({ 
      error: `Failed to access AMU_HH table: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});



// AMU prevalence calculation endpoint - using only AMU_HH table
app.get("/make-server-2267887d/amu-prevalence", async (c) => {
  try {
    console.log('AMU prevalence endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    let query = supabase.from('AMU_HH').select('*', { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    console.log('Applying filters to AMU_HH table');
    
    // Define allowed filter columns
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    // Apply NULL filtering for antibiotic_yn field to ensure consistent calculations
    query = query.not('antibiotic_yn', 'is', null);
    
    const { data: filteredRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records from AMU_HH:`, totalRecords);
    console.log('Sample record structure:', filteredRecords?.[0]);
    
    // Calculate prevalence based on antibiotic_yn boolean field from AMU_HH table
    // Patients with ≥1 Systemic Antibacterial = those where antibiotic_yn = TRUE
    let patientsWithAntibiotics = 0;
    if (filteredRecords && filteredRecords.length > 0) {
      // Check for antibiotic_yn field (case variations)
      const firstRecord = filteredRecords[0];
      console.log('First record fields:', Object.keys(firstRecord));
      
      if ('antibiotic_yn' in firstRecord) {
        // STRICT VALIDATION: Only exact boolean true counts as having antibiotics
        patientsWithAntibiotics = filteredRecords.filter(record => 
          record.antibiotic_yn === true
        ).length;
        console.log('Used antibiotic_yn field for calculation (strict boolean validation)');
      } else if ('Antibiotic_yn' in firstRecord) {
        // STRICT VALIDATION: Only exact boolean true counts as having antibiotics
        patientsWithAntibiotics = filteredRecords.filter(record => 
          record.Antibiotic_yn === true
        ).length;
        console.log('Used Antibiotic_yn field for calculation (strict boolean validation)');
      } else if ('antibiotic' in firstRecord && typeof firstRecord.antibiotic === 'boolean') {
        patientsWithAntibiotics = filteredRecords.filter(record => 
          record.antibiotic === true
        ).length;
        console.log('Used antibiotic boolean field for calculation');
      } else {
        console.error('No antibiotic_yn boolean field found in AMU_HH table');
        console.error('Available fields:', Object.keys(firstRecord));
        throw new Error('antibiotic_yn field not found in AMU_HH table');
      }
    }
    
    const patientsWithoutAntibiotics = (totalRecords || 0) - patientsWithAntibiotics;
    
    console.log('AMU_HH prevalence calculation:', { 
      totalRecords, 
      patientsWithAntibiotics, 
      patientsWithoutAntibiotics,
      calculation: 'Based on antibiotic_yn = TRUE from AMU_HH table'
    });
    
    const prevalenceData = {
      totalRecords: totalRecords || 0,
      patientsWithAntibiotics,
      patientsWithoutAntibiotics,
      prevalencePercentage: totalRecords > 0 ? (patientsWithAntibiotics / totalRecords * 100).toFixed(1) : "0.0",
      data: [
        {
          name: "Patients with ≥1 Systemic Antibacterial",
          value: totalRecords > 0 ? Number(((patientsWithAntibiotics / totalRecords) * 100).toFixed(1)) : 0,
          color: "#2563eb"
        },
        {
          name: "Patients without Systemic Antibacterials", 
          value: totalRecords > 0 ? Number(((patientsWithoutAntibiotics / totalRecords) * 100).toFixed(1)) : 0,
          color: "#e5e7eb"
        }
      ],
      hospitalName: getHospitalName(filters.hospital),
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH'
    };
    
    console.log('Returning AMU_HH prevalence data:', prevalenceData);
    return c.json(prevalenceData);
  } catch (error) {
    console.error('Error calculating AMU prevalence from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate prevalence from AMU_HH table: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Dynamic filter values endpoint - fetches unique values for AMU_HH table columns
app.get("/make-server-2267887d/amu-filter-values", async (c) => {
  try {
    const columnName = c.req.query('column');
    
    if (!columnName) {
      return c.json({ error: 'Column name is required' }, 400);
    }
    
    console.log(`Fetching unique values for column: ${columnName}`);
    
    // Validate that the column is one of the allowed filter columns
    const allowedColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    if (!allowedColumns.includes(columnName)) {
      return c.json({ 
        error: `Invalid column name. Allowed columns: ${allowedColumns.join(', ')}` 
      }, 400);
    }
    
    // Check AMU_HH table
    await checkAMUTable();
    
    // Fetch distinct values for the specified column
    const { data, error } = await supabase
      .from('AMU_HH')
      .select(columnName)
      .not(columnName, 'is', null);  // Exclude null values
    
    if (error) {
      console.error(`Error fetching values for column ${columnName}:`, error);
      throw new Error(`Failed to fetch values for column ${columnName}: ${error.message}`);
    }
    
    // Extract unique values and sort them
    const uniqueValues = [...new Set(data.map(record => record[columnName]))];
    console.log(`Found ${uniqueValues.length} unique values for ${columnName}:`, uniqueValues);
    
    return c.json({
      column: columnName,
      values: uniqueValues,
      count: uniqueValues.length,
      dataSource: 'AMU_HH'
    });
    
  } catch (error) {
    console.error('Error fetching filter values:', error);
    return c.json({ 
      error: `Failed to fetch filter values: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// AMR filter values endpoint - fetches unique values for AMR_HH table columns
app.get("/make-server-2267887d/amr-filter-values", async (c) => {
  try {
    console.log('=== AMR Filter Values Endpoint Called ===');
    const columnName = c.req.query('column');
    
    if (!columnName) {
      console.error('No column name provided');
      return c.json({ error: 'Column name is required' }, 400);
    }
    
    console.log(`Fetching unique values for AMR_HH column: ${columnName}`);
    
    // Validate that the column is one of the allowed AMR_HH filter columns
    const allowedAMRColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE',
      'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP', 'ORGANISM', 'SPECIMEN',
      'SPECIES'
    ];
    
    if (!allowedAMRColumns || !allowedAMRColumns.includes(columnName)) {
      console.error(`Invalid column name: ${columnName}. Allowed columns:`, allowedAMRColumns);
      return c.json({ 
        error: `Invalid column name. Allowed columns: ${allowedAMRColumns.join(', ')}` 
      }, 400);
    }
    
    // Check AMR_HH table exists
    console.log('Checking AMR_HH table availability...');
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Fetch distinct values for the specified column from AMR_HH
    const { data, error } = await supabase
      .from('AMR_HH')
      .select(columnName)
      .not(columnName, 'is', null);  // Exclude null values
    
    if (error) {
      console.error(`Error fetching values for column ${columnName}:`, error);
      throw new Error(`Failed to fetch values for column ${columnName}: ${error.message}`);
    }
    
    // Extract unique values and sort them
    const uniqueValues = [...new Set(data.map(record => record[columnName]))];
    console.log(`Found ${uniqueValues.length} unique values for ${columnName}:`, uniqueValues.slice(0, 10));
    
    return c.json({
      success: true,
      column: columnName,
      values: uniqueValues,
      count: uniqueValues.length,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in AMR filter values endpoint:', error);
    return c.json({ 
      success: false,
      error: `Failed to fetch AMR filter values: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// AMR Resistance Patterns endpoint - calculates key sentinel phenotypes
app.get("/make-server-2267887d/amr-resistance-patterns", async (c) => {
  try {
    console.log('AMR resistance patterns endpoint called');
    
    // Check if AMR_HH table exists
    const { data: tableExists } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (!tableExists) {
      throw new Error('AMR_HH table not accessible');
    }
    
    const patterns = [];
    
    // DEBUG: Check what organisms exist in the database
    console.log('DEBUG: Checking available organisms in AMR_HH table...');
    const { data: allOrganisms, error: orgError } = await supabase
      .from('AMR_HH')
      .select('ORGANISM')
      .not('ORGANISM', 'is', null);
    
    if (orgError) {
      console.error('DEBUG: Error fetching organisms:', orgError);
    } else {
      const uniqueOrganisms = [...new Set(allOrganisms?.map(record => record.ORGANISM) || [])];
      console.log(`DEBUG: Found ${uniqueOrganisms.length} unique organisms:`, uniqueOrganisms.sort());
      
      // Check specifically for Enterococci
      const enterococciLike = uniqueOrganisms.filter(org => 
        org?.toLowerCase().includes('ent') || 
        org?.toLowerCase().includes('efa') || 
        org?.toLowerCase().includes('efm') ||
        org?.toLowerCase().includes('enterococ')
      );
      console.log('DEBUG: Potential Enterococci organisms:', enterococciLike);
    }
    
    // 1. MRSA: (ORGANISM === sau AND FOX_ND30 === R)/(ORGANISM === sau) * 100
    console.log('Calculating MRSA resistance...');
    const { data: sauData, error: sauError } = await supabase
      .from('AMR_HH')
      .select('FOX_ND30')
      .eq('ORGANISM', 'sau')
      .not('FOX_ND30', 'is', null);
    
    if (sauError) {
      console.error('Error fetching S. aureus data:', sauError);
    } else if (sauData && sauData.length > 0) {
      const totalSau = sauData.length;
      const resistantSau = sauData.filter(record => 
        String(record.FOX_ND30 || '').toUpperCase() === 'R'
      ).length;
      
      if (totalSau >= 30) { // Only include if n >= 30
        const percentage = Math.round((resistantSau / totalSau) * 1000) / 10;
        patterns.push({
          pattern: 'MRSA',
          resistant: resistantSau,
          total: totalSau,
          percentage: percentage
        });
        console.log(`MRSA: ${resistantSau}/${totalSau} = ${percentage}%`);
      }
    }
    
    // 2. 3rd-Gen Ceph-R E. coli: (ORGANISM === eco AND (CAZ_ND30 === R OR CRO_ND30 === R OR CTX_ND30 === R))/(ORGANISM === eco) * 100
    console.log('Calculating 3rd-Gen Ceph-R E. coli...');
    const { data: ecoData, error: ecoError } = await supabase
      .from('AMR_HH')
      .select('CTX_ND30, CRO_ND30, CAZ_ND30')
      .eq('ORGANISM', 'eco');
    
    if (ecoError) {
      console.error('Error fetching E. coli data:', ecoError);
    } else if (ecoData && ecoData.length > 0) {
      const validEcoData = ecoData.filter(record => 
        (record.CTX_ND30 && ['S', 'I', 'R'].includes(String(record.CTX_ND30).toUpperCase())) ||
        (record.CRO_ND30 && ['S', 'I', 'R'].includes(String(record.CRO_ND30).toUpperCase())) ||
        (record.CAZ_ND30 && ['S', 'I', 'R'].includes(String(record.CAZ_ND30).toUpperCase()))
      );
      
      const totalEco = validEcoData.length;
      const resistantEco = validEcoData.filter(record => 
        String(record.CTX_ND30 || '').toUpperCase() === 'R' ||
        String(record.CRO_ND30 || '').toUpperCase() === 'R' ||
        String(record.CAZ_ND30 || '').toUpperCase() === 'R'
      ).length;
      
      if (totalEco >= 30) {
        const percentage = Math.round((resistantEco / totalEco) * 1000) / 10;
        patterns.push({
          pattern: '3rd-Gen Ceph-R E. coli',
          resistant: resistantEco,
          total: totalEco,
          percentage: percentage
        });
        console.log(`3rd-Gen Ceph-R E. coli: ${resistantEco}/${totalEco} = ${percentage}%`);
      }
    }
    
    // 3. Carbapenem-R GNB: (ORG_TYPE === - AND MEM_ND10 ===R OR ETP_ND10 ===R )/(ORG_TYPE === -) * 100
    console.log('Calculating Carbapenem-R GNB using ORG_TYPE...');
    const { data: gnbData, error: gnbError } = await supabase
      .from('AMR_HH')
      .select('ORG_TYPE, MEM_ND10, ETP_ND10')
      .eq('ORG_TYPE', '-'); // Only gram negative bacteria
    
    if (gnbError) {
      console.error('Error fetching gram negative bacteria data:', gnbError);
    } else if (gnbData && gnbData.length > 0) {
      // Only count records with valid S/I/R susceptibility data for either MEM or ETP
      const validGnbData = gnbData.filter(record => 
        (record.MEM_ND10 && ['S', 'I', 'R'].includes(String(record.MEM_ND10).toUpperCase())) ||
        (record.ETP_ND10 && ['S', 'I', 'R'].includes(String(record.ETP_ND10).toUpperCase()))
      );
      
      const totalGnb = validGnbData.length;
      const resistantGnb = validGnbData.filter(record => 
        String(record.MEM_ND10 || '').toUpperCase() === 'R' ||
        String(record.ETP_ND10 || '').toUpperCase() === 'R'
      ).length;
      
      if (totalGnb >= 30) {
        const percentage = Math.round((resistantGnb / totalGnb) * 1000) / 10;
        patterns.push({
          pattern: 'Carbapenem-R GNB',
          resistant: resistantGnb,
          total: totalGnb,
          percentage: percentage
        });
        console.log(`Carbapenem-R GNB (ORG_TYPE = -): ${resistantGnb}/${totalGnb} = ${percentage}%`);
      }
    }
    
    // 4. Vancomycin-R Enterococci: Use same endpoint as Priority Bars component
    console.log('Calculating Vancomycin-R Enterococci using dedicated endpoint...');
    try {
      const vancomycinUrl = `https://${Deno.env.get('SUPABASE_URL').replace('https://', '')}/functions/v1/make-server-2267887d/amr-enterococci-vancomycin-resistance`;
      console.log('Calling vancomycin endpoint:', vancomycinUrl);
      
      const vancomycinResponse = await fetch(vancomycinUrl, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (vancomycinResponse.ok) {
        const vancomycinData = await vancomycinResponse.json();
        console.log('Vancomycin-R Enterococci endpoint response:', vancomycinData);
        
        if (vancomycinData.success && vancomycinData.totalTested >= 30) {
          patterns.push({
            pattern: 'Vancomycin-R Enterococci',
            resistant: vancomycinData.resistantCount,
            total: vancomycinData.totalTested,
            percentage: vancomycinData.resistanceRate
          });
          console.log(`SUCCESS: Vancomycin-R Enterococci added to patterns: ${vancomycinData.resistantCount}/${vancomycinData.totalTested} = ${vancomycinData.resistanceRate}%`);
        } else if (vancomycinData.success) {
          console.log(`INSUFFICIENT DATA: Vancomycin-R Enterococci has only ${vancomycinData.totalTested} isolates (need >= 30)`);
        } else {
          console.log('ERROR: Vancomycin endpoint returned success=false:', vancomycinData);
        }
      } else {
        const errorText = await vancomycinResponse.text();
        console.error('Error calling vancomycin endpoint:', errorText);
      }
    } catch (error) {
      console.error('Error fetching Vancomycin-R Enterococci data:', error);
    }
    
    // Sort patterns by resistance percentage (highest first)
    patterns.sort((a, b) => b.percentage - a.percentage);
    
    console.log(`FINAL RESULT: Calculated ${patterns.length} resistance patterns with n >= 30`);
    console.log('Final patterns array:', patterns);
    patterns.forEach((pattern, index) => {
      console.log(`  ${index + 1}. ${pattern.pattern}: ${pattern.resistant}/${pattern.total} = ${pattern.percentage}%`);
    });
    
    return c.json({
      success: true,
      patterns: patterns,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString(),
      note: 'Key sentinel phenotypes for antimicrobial resistance surveillance'
    });
    
  } catch (error) {
    console.error('Error calculating resistance patterns:', error);
    return c.json({ 
      success: false,
      error: `Failed to calculate resistance patterns: ${error.message}`,
      patterns: [],
      dataSource: 'error'
    }, 500);
  }
});

// AMR Resistance Patterns endpoint (NO SAMPLE SIZE LIMIT) - calculates key sentinel phenotypes without n≥30 threshold
app.get("/make-server-2267887d/amr-resistance-patterns-no-limit", async (c) => {
  try {
    console.log('AMR resistance patterns (no limit) endpoint called');
    
    // Check if AMR_HH table exists
    const { data: tableExists } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (!tableExists) {
      throw new Error('AMR_HH table not accessible');
    }
    
    const patterns = [];
    
    // 1. MRSA: (ORGANISM === sau AND FOX_ND30 === R)/(ORGANISM === sau) * 100
    console.log('Calculating MRSA resistance (no limit)...');
    const { data: sauData, error: sauError } = await supabase
      .from('AMR_HH')
      .select('FOX_ND30')
      .eq('ORGANISM', 'sau')
      .not('FOX_ND30', 'is', null);
    
    if (sauError) {
      console.error('Error fetching S. aureus data:', sauError);
    } else if (sauData && sauData.length > 0) {
      const totalSau = sauData.length;
      const resistantSau = sauData.filter(record => 
        String(record.FOX_ND30 || '').toUpperCase() === 'R'
      ).length;
      
      // No sample size limit - include regardless of n
      const percentage = Math.round((resistantSau / totalSau) * 1000) / 10;
      patterns.push({
        pattern: 'MRSA',
        resistant: resistantSau,
        total: totalSau,
        percentage: percentage
      });
      console.log(`MRSA (no limit): ${resistantSau}/${totalSau} = ${percentage}%`);
    }
    
    // 2. 3rd-Gen Ceph-R E. coli: (ORGANISM === eco AND (CAZ_ND30 === R OR CRO_ND30 === R OR CTX_ND30 === R))/(ORGANISM === eco) * 100
    console.log('Calculating 3rd-Gen Ceph-R E. coli (no limit)...');
    const { data: ecoData, error: ecoError } = await supabase
      .from('AMR_HH')
      .select('CTX_ND30, CRO_ND30, CAZ_ND30')
      .eq('ORGANISM', 'eco');
    
    if (ecoError) {
      console.error('Error fetching E. coli data:', ecoError);
    } else if (ecoData && ecoData.length > 0) {
      const validEcoData = ecoData.filter(record => 
        (record.CTX_ND30 && ['S', 'I', 'R'].includes(String(record.CTX_ND30).toUpperCase())) ||
        (record.CRO_ND30 && ['S', 'I', 'R'].includes(String(record.CRO_ND30).toUpperCase())) ||
        (record.CAZ_ND30 && ['S', 'I', 'R'].includes(String(record.CAZ_ND30).toUpperCase()))
      );
      
      const totalEco = validEcoData.length;
      const resistantEco = validEcoData.filter(record => 
        String(record.CTX_ND30 || '').toUpperCase() === 'R' ||
        String(record.CRO_ND30 || '').toUpperCase() === 'R' ||
        String(record.CAZ_ND30 || '').toUpperCase() === 'R'
      ).length;
      
      // No sample size limit - include regardless of n
      if (totalEco > 0) {
        const percentage = Math.round((resistantEco / totalEco) * 1000) / 10;
        patterns.push({
          pattern: '3rd-Gen Ceph-R E. coli',
          resistant: resistantEco,
          total: totalEco,
          percentage: percentage
        });
        console.log(`3rd-Gen Ceph-R E. coli (no limit): ${resistantEco}/${totalEco} = ${percentage}%`);
      }
    }
    
    // 3. Carbapenem-R GNB: (ORG_TYPE === - AND MEM_ND10 ===R OR ETP_ND10 ===R )/(ORG_TYPE === -) * 100
    console.log('Calculating Carbapenem-R GNB (no limit)...');
    const { data: gnbData, error: gnbError } = await supabase
      .from('AMR_HH')
      .select('ORG_TYPE, MEM_ND10, ETP_ND10')
      .eq('ORG_TYPE', '-'); // Only gram negative bacteria
    
    if (gnbError) {
      console.error('Error fetching gram negative bacteria data:', gnbError);
    } else if (gnbData && gnbData.length > 0) {
      // Only count records with valid S/I/R susceptibility data for either MEM or ETP
      const validGnbData = gnbData.filter(record => 
        (record.MEM_ND10 && ['S', 'I', 'R'].includes(String(record.MEM_ND10).toUpperCase())) ||
        (record.ETP_ND10 && ['S', 'I', 'R'].includes(String(record.ETP_ND10).toUpperCase()))
      );
      
      const totalGnb = validGnbData.length;
      const resistantGnb = validGnbData.filter(record => 
        String(record.MEM_ND10 || '').toUpperCase() === 'R' ||
        String(record.ETP_ND10 || '').toUpperCase() === 'R'
      ).length;
      
      // No sample size limit - include regardless of n
      if (totalGnb > 0) {
        const percentage = Math.round((resistantGnb / totalGnb) * 1000) / 10;
        patterns.push({
          pattern: 'Carbapenem-R GNB',
          resistant: resistantGnb,
          total: totalGnb,
          percentage: percentage
        });
        console.log(`Carbapenem-R GNB (no limit): ${resistantGnb}/${totalGnb} = ${percentage}%`);
      }
    }
    
    // 4. Vancomycin-R Enterococci: Use same endpoint as Priority Bars component
    console.log('Calculating Vancomycin-R Enterococci (no limit)...');
    try {
      const vancomycinUrl = `https://${Deno.env.get('SUPABASE_URL').replace('https://', '')}/functions/v1/make-server-2267887d/amr-enterococci-vancomycin-resistance`;
      console.log('Calling vancomycin endpoint:', vancomycinUrl);
      
      const vancomycinResponse = await fetch(vancomycinUrl, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (vancomycinResponse.ok) {
        const vancomycinData = await vancomycinResponse.json();
        console.log('Vancomycin-R Enterococci endpoint response (no limit):', vancomycinData);
        
        // Include regardless of sample size (no totalTested >= 30 check)
        if (vancomycinData.success && vancomycinData.totalTested > 0) {
          patterns.push({
            pattern: 'Vancomycin-R Enterococci',
            resistant: vancomycinData.resistantCount,
            total: vancomycinData.totalTested,
            percentage: vancomycinData.resistanceRate
          });
          console.log(`SUCCESS: Vancomycin-R Enterococci added (no limit): ${vancomycinData.resistantCount}/${vancomycinData.totalTested} = ${vancomycinData.resistanceRate}%`);
        } else if (vancomycinData.success) {
          console.log(`NO DATA: Vancomycin-R Enterococci has ${vancomycinData.totalTested} isolates`);
        } else {
          console.log('ERROR: Vancomycin endpoint returned success=false:', vancomycinData);
        }
      } else {
        const errorText = await vancomycinResponse.text();
        console.error('Error calling vancomycin endpoint:', errorText);
      }
    } catch (error) {
      console.error('Error fetching Vancomycin-R Enterococci data:', error);
    }
    
    // Sort patterns by resistance percentage (highest first)
    patterns.sort((a, b) => b.percentage - a.percentage);
    
    console.log(`FINAL RESULT: Calculated ${patterns.length} resistance patterns (no sample size limit)`);
    console.log('Final patterns array (no limit):', patterns);
    patterns.forEach((pattern, index) => {
      console.log(`  ${index + 1}. ${pattern.pattern}: ${pattern.resistant}/${pattern.total} = ${pattern.percentage}%`);
    });
    
    return c.json({
      success: true,
      patterns: patterns,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString(),
      note: 'Key sentinel phenotypes (no sample size limit) for antimicrobial resistance surveillance'
    });
    
  } catch (error) {
    console.error('Error calculating resistance patterns (no limit):', error);
    return c.json({ 
      success: false,
      error: `Failed to calculate resistance patterns: ${error.message}`,
      patterns: [],
      dataSource: 'error'
    }, 500);
  }
});

// Dynamic filter values endpoint for AMR_HH table - fetches unique values for AMR_HH table columns
app.get("/make-server-2267887d/amr-filter-values", async (c) => {
  try {
    const columnName = c.req.query('column');
    
    if (!columnName) {
      return c.json({ error: 'Column name is required' }, 400);
    }
    
    console.log(`Fetching unique values for AMR_HH column: ${columnName}`);
    
    // Validate that the column is one of the allowed AMR_HH filter columns
    const allowedColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 
      'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 
      'YEAR_SPEC', 'YEAR_REP'
    ];
    
    if (!allowedColumns.includes(columnName)) {
      return c.json({ 
        error: `Invalid column name. Allowed AMR_HH columns: ${allowedColumns.join(', ')}` 
      }, 400);
    }
    
    // Check if AMR_HH table exists
    const { data: tableExists } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (!tableExists) {
      throw new Error('AMR_HH table not accessible');
    }
    
    // Fetch distinct values for the specified column
    const { data, error } = await supabase
      .from('AMR_HH')
      .select(columnName)
      .not(columnName, 'is', null);  // Exclude null values
    
    if (error) {
      console.error(`Error fetching values for AMR_HH column ${columnName}:`, error);
      throw new Error(`Failed to fetch values for column ${columnName}: ${error.message}`);
    }
    
    // Extract unique values and sort them
    const uniqueValues = [...new Set(data.map(record => record[columnName]))];
    console.log(`Found ${uniqueValues.length} unique values for ${columnName}:`, uniqueValues);
    
    return c.json({
      column: columnName,
      values: uniqueValues,
      count: uniqueValues.length,
      dataSource: 'AMR_HH'
    });
    
  } catch (error) {
    console.error('Error fetching AMR filter values:', error);
    return c.json({ 
      error: `Failed to fetch AMR filter values: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// AMR Heatmap data endpoint - calculates resistance percentages for pathogen-antibiotic combinations (optimized)
app.get("/make-server-2267887d/amr-heatmap", async (c) => {
  try {
    console.log('AMR heatmap endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check if AMR_HH table exists
    const { data: tableExists } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (!tableExists) {
      throw new Error('AMR_HH table not accessible');
    }
    
    // Define allowed filter columns for AMR_HH
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 
      'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 
      'YEAR_SPEC', 'YEAR_REP'
    ];
    
    // Define core antibiotic columns (reduced set for performance)
    const antibioticColumns = {
      'AMK_ND30': 'Amikacin',
      'AMC_ND20': 'Amoxiclav',
      'AMP_ND10': 'Ampicillin',
      'CIP_ND5': 'Ciprofloxacin',
      'GEN_ND10': 'Gentamicin',
      'CTX_ND30': 'Cefotaxime',
      'CRO_ND30': 'Ceftriaxone',
      'MEM_ND10': 'Meropenem',
      'AMX_ND30': 'Amoxicillin',
      'AZM_ND15': 'Azithromycin',
      'CAZ_ND30': 'Ceftazidime',
      'CHL_ND30': 'Chloramphenicol',
      'CLI_ND2': 'Clindamycin',
      'CXM_ND30': 'Cefuroxime',
      'ERY_ND15': 'Erythromycin',
      'ETP_ND10': 'Ertapenem',
      'FOX_ND30': 'Cefoxitin',
      'LVX_ND5': 'Levofloxacin',
      'OXA_ND1': 'Oxacillin',
      'PNV_ND10': 'Penicillin',
      'SXT_ND1_2': 'Sulfamethoxazole-Trimethoprim',
      'TCY_ND30': 'Tetracycline',
      'TGC_ND15': 'Tigecycline',
      'TZP_ND100': 'Piperacillin-Tazobactam',
      // New antibiotic columns added to AMR_HH table
      'CLO_ND5': 'Cloxacillin',
      'FEP_ND30': 'Cefepime',
      'FLC_ND': 'Flucloxacillin',
      'LEX_ND30': 'Cephalexin',
      'LIN_ND4': 'Lincomycin',
      'LNZ_ND30': 'Linezolid',
      'MNO_ND30': 'Minocycline',
      'NAL_ND30': 'Nalidixic Acid',
      'PEN_ND10': 'Penicillin G',
      'RIF_ND5': 'Rifampin',
      'VAN_ND30': 'Vancomycin'
    };
    
    // Build base query with filters
    let baseQuery = supabase
      .from('AMR_HH')
      .select('ORGANISM');
    
    const appliedFilters = [];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        baseQuery = baseQuery.eq(key, value);
        appliedFilters.push([key, value]);
      }
    });
    
    // Get unique organisms efficiently
    const { data: organismsData, error: organismsError } = await baseQuery
      .not('ORGANISM', 'is', null);
    
    if (organismsError) {
      console.error('Error getting organisms:', organismsError);
      throw new Error(`Failed to get organisms: ${organismsError.message}`);
    }
    
    const allOrganisms = [...new Set(organismsData?.map(record => record.ORGANISM) || [])];
    console.log(`Found ${allOrganisms.length} unique organisms in database:`, allOrganisms);
    
    // Define target organisms for surveillance
    const targetOrganisms = ['ac-', 'eco', 'kpn', 'ngo', 'sal', 'shi', 'sau', 'spn'];
    
    // Filter to only include target organisms that exist in the data
    const organisms = allOrganisms.filter(organism => 
      targetOrganisms.includes(organism.toLowerCase())
    );
    console.log(`Processing ${organisms.length} target surveillance organisms:`, organisms);
    
    const heatmapData: Record<string, Record<string, number>> = {};
    const heatmapCounts: Record<string, Record<string, { resistant: number, total: number }>> = {};
    const antibioticsWithData = new Set<string>();
    
    // Optimized: Get all data in one query, then process locally
    const antibioticColumnNames = Object.keys(antibioticColumns);
    const selectColumns = ['ORGANISM', ...antibioticColumnNames];
    
    // Build the main query with all needed columns
    let mainQuery = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .in('ORGANISM', organisms);

    // Apply filters
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        mainQuery = mainQuery.eq(key, value);
      }
    });

    console.log('Executing optimized batch query for all organisms and antibiotics...');
    const { data: allData, error: batchError } = await mainQuery;
    
    if (batchError) {
      console.error('Error in batch query:', batchError);
      throw new Error(`Database query failed: ${batchError.message}`);
    }

    if (!allData || allData.length === 0) {
      console.log('No data returned from batch query');
      // Return empty structure
      organisms.forEach(organism => {
        heatmapData[organism] = {};
        heatmapCounts[organism] = {};
        antibioticColumnNames.forEach(columnName => {
          heatmapCounts[organism][columnName] = { resistant: 0, total: 0 };
          heatmapData[organism][columnName] = -1;
        });
      });
    } else {
      console.log(`Processing ${allData.length} records locally...`);
      
      // Initialize data structures
      organisms.forEach(organism => {
        heatmapData[organism] = {};
        heatmapCounts[organism] = {};
      });

      // Process each organism-antibiotic combination locally
      for (const organism of organisms) {
        const organismData = allData.filter(record => record.ORGANISM === organism);
        
        for (const columnName of antibioticColumnNames) {
          // Filter for valid resistance values (S, I, R)
          const validData = organismData.filter(record => {
            const value = String(record[columnName] || '').toUpperCase();
            return ['S', 'I', 'R'].includes(value);
          });
          
          const totalTested = validData.length;
          const resistantCount = validData.filter(record => 
            String(record[columnName] || '').toUpperCase() === 'R'
          ).length;
          
          // Store count data regardless of threshold
          heatmapCounts[organism][columnName] = {
            resistant: resistantCount,
            total: totalTested
          };
          
          // Calculate percentage or mark as insufficient data if N < 30 (consistent with other endpoints)
          if (totalTested >= 30) {
            const percentage = Math.round((resistantCount / totalTested) * 1000) / 10;
            heatmapData[organism][columnName] = percentage;
            antibioticsWithData.add(columnName);
          } else {
            heatmapData[organism][columnName] = -1; // Mark as insufficient data
          }
        }
      }
    }
    
    // Get total record count
    let countQuery = supabase
      .from('AMR_HH')
      .select('*', { count: 'exact', head: true });
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        countQuery = countQuery.eq(key, value);
      }
    });
    
    const { count: totalRecords } = await countQuery;
    
    const result = {
      organisms: organisms,
      antibiotics: Array.from(antibioticsWithData).sort(),
      heatmapData,
      heatmapCounts,
      totalRecords: totalRecords || 0,
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString(),
      appliedFilters,
      note: `Showing ${organisms.length} target surveillance organisms: Acinetobacter spp., E. coli, K. pneumoniae, N. gonorrhoeae, Salmonella spp., Shigella spp., S. aureus, S. pneumoniae`
    };
    
    console.log(`Calculated heatmap data for ${organisms.length} target organisms and ${antibioticsWithData.size} antibiotics`);
    return c.json(result);
    
  } catch (error) {
    console.error('Error calculating AMR heatmap data:', error);
    return c.json({ 
      error: `Failed to calculate heatmap data: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Analyze antibiotic_yn distribution in AMU_HH table
app.get("/make-server-2267887d/amu-antibiotic-distribution", async (c) => {
  try {
    console.log('AMU antibiotic distribution analysis endpoint called');
    
    // Check AMU_HH table
    await checkAMUTable();
    
    // Get all records to analyze antibiotic_yn distribution
    const { data: allRecords, count: totalRecords, error } = await supabase
      .from('AMU_HH')
      .select('antibiotic_yn', { count: 'exact' });
    
    if (error) {
      console.error('Error querying AMU_HH data for distribution analysis:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Analyzing ${totalRecords} records from AMU_HH table`);
    
    // Analyze the distribution of antibiotic_yn values
    const distribution = {
      total: totalRecords || 0,
      true_values: 0,
      false_values: 0, 
      null_values: 0,
      other_values: 0,
      unique_values: new Set(),
      sample_values: []
    };
    
    if (allRecords && allRecords.length > 0) {
      console.log('Sample of first 10 antibiotic_yn values:', 
        allRecords.slice(0, 10).map(r => r.antibiotic_yn));
      
      allRecords.forEach((record, index) => {
        const value = record.antibiotic_yn;
        distribution.unique_values.add(value);
        
        // Store first 20 sample values for inspection
        if (index < 20) {
          distribution.sample_values.push({
            value: value,
            type: typeof value,
            stringified: String(value)
          });
        }
        
        // Count different value types
        if (value === true || value === 'true' || value === 1 || value === '1') {
          distribution.true_values++;
        } else if (value === false || value === 'false' || value === 0 || value === '0') {
          distribution.false_values++;
        } else if (value === null || value === undefined) {
          distribution.null_values++;
        } else {
          distribution.other_values++;
        }
      });
    }
    
    // Convert Set to Array for JSON serialization
    const uniqueValuesArray = Array.from(distribution.unique_values);
    
    const analysisResult = {
      table: 'AMU_HH',
      field: 'antibiotic_yn',
      totalRecords: distribution.total,
      distribution: {
        true_count: distribution.true_values,
        false_count: distribution.false_values,
        null_count: distribution.null_values,
        other_count: distribution.other_values,
        true_percentage: distribution.total > 0 ? 
          ((distribution.true_values / distribution.total) * 100).toFixed(2) : '0.00',
        false_percentage: distribution.total > 0 ? 
          ((distribution.false_values / distribution.total) * 100).toFixed(2) : '0.00',
        null_percentage: distribution.total > 0 ? 
          ((distribution.null_values / distribution.total) * 100).toFixed(2) : '0.00',
        other_percentage: distribution.total > 0 ? 
          ((distribution.other_values / distribution.total) * 100).toFixed(2) : '0.00'
      },
      uniqueValues: uniqueValuesArray,
      sampleValues: distribution.sample_values,
      dataSource: 'real_supabase_table',
      timestamp: new Date().toISOString()
    };
    
    console.log('AMU_HH antibiotic_yn distribution analysis:', analysisResult);
    return c.json(analysisResult);
    
  } catch (error) {
    console.error('Error analyzing AMU_HH antibiotic distribution:', error);
    return c.json({ 
      error: `Failed to analyze antibiotic distribution: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// ATC distribution endpoint - fetches ATC3/4/5 distributions from AMU_HH table
app.get("/make-server-2267887d/amu-atc-distribution", async (c) => {
  try {
    console.log('ATC distribution endpoint called');
    const filters = c.req.query();
    const atcLevel = filters.atc_level || 'atc4'; // Default to atc4
    console.log('Query filters:', filters);
    console.log('ATC level requested:', atcLevel);
    
    // Validate ATC level
    const validAtcLevels = ['atc3', 'atc4', 'atc5'];
    if (!validAtcLevels.includes(atcLevel)) {
      return c.json({ 
        error: `Invalid ATC level. Must be one of: ${validAtcLevels.join(', ')}` 
      }, 400);
    }
    
    // Check AMU_HH table
    await checkAMUTable();
    
    let query = supabase.from('AMU_HH').select(`${atcLevel}, antimicrobial_name`, { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    console.log('Applying filters to AMU_HH table for ATC distribution');
    
    // Define allowed filter columns (same as prevalence endpoint)
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns (except atc_level)
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters' && key !== 'atc_level') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    // Only get records where the ATC field is not null
    query = query.not(atcLevel, 'is', null);
    
    const { data: filteredRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for ATC distribution:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records for ATC ${atcLevel} distribution:`, totalRecords);
    console.log('Sample record:', filteredRecords?.[0]);
    
    // Calculate ATC distribution
    const atcCounts: Record<string, { count: number; names: Set<string> }> = {};
    
    if (filteredRecords && filteredRecords.length > 0) {
      filteredRecords.forEach(record => {
        const atcCode = record[atcLevel];
        const antimicrobialName = record.antimicrobial_name;
        
        if (atcCode) {
          if (!atcCounts[atcCode]) {
            atcCounts[atcCode] = { count: 0, names: new Set() };
          }
          atcCounts[atcCode].count++;
          
          // For ATC5, collect antimicrobial names
          if (atcLevel === 'atc5' && antimicrobialName) {
            atcCounts[atcCode].names.add(antimicrobialName);
          }
        }
      });
    }
    
    // Convert to array format with percentages
    const distributionData = Object.entries(atcCounts)
      .map(([atcCode, data]) => {
        // For ATC5, use the antimicrobial name if available, otherwise use the code
        let label = atcCode;
        if (atcLevel === 'atc5' && data.names.size > 0) {
          // Use the most common/first antimicrobial name
          label = Array.from(data.names)[0];
        }
        
        return {
          atcCode,
          label,
          count: data.count,
          percentage: totalRecords > 0 ? ((data.count / totalRecords) * 100) : 0,
          names: Array.from(data.names) // All antimicrobial names for this ATC code
        };
      })
      .sort((a, b) => b.count - a.count); // Sort by count descending
    
    console.log(`ATC ${atcLevel} distribution calculated:`, {
      totalRecords,
      uniqueAtcCodes: distributionData.length,
      topItems: distributionData.slice(0, 5)
    });
    
    const result = {
      atcLevel,
      totalRecords: totalRecords || 0,
      distribution: distributionData,
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log(`Returning ATC ${atcLevel} distribution data`);
    return c.json(result);
    
  } catch (error) {
    console.error('Error calculating ATC distribution from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate ATC distribution: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// AWaRe Share calculation endpoint - calculates proportion of WATCH + RESERVE from AMU_HH table
app.get("/make-server-2267887d/amu-aware-share", async (c) => {
  try {
    console.log('AWaRe Share calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    let query = supabase.from('AMU_HH').select('aware', { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    console.log('Applying filters to AMU_HH table for AWaRe Share calculation');
    
    // Define allowed filter columns (same as other endpoints)
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    // Only get records where aware field is not null
    query = query.not('aware', 'is', null);
    
    const { data: filteredRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for AWaRe Share:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records with AWaRe data:`, totalRecords);
    console.log('Sample AWaRe values:', filteredRecords?.slice(0, 10).map(r => r.aware));
    
    // Calculate AWaRe distribution
    let watchCount = 0;
    let reserveCount = 0;
    let accessCount = 0;
    let otherCount = 0;
    
    if (filteredRecords && filteredRecords.length > 0) {
      filteredRecords.forEach(record => {
        const aware = record.aware;
        if (aware) {
          const awareUpper = aware.toString().toUpperCase();
          if (awareUpper === 'WATCH') {
            watchCount++;
          } else if (awareUpper === 'RESERVE') {
            reserveCount++;
          } else if (awareUpper === 'ACCESS') {
            accessCount++;
          } else {
            otherCount++;
          }
        }
      });
    }
    
    const watchReserveCount = watchCount + reserveCount;
    const watchReservePercentage = totalRecords > 0 ? (watchReserveCount / totalRecords * 100) : 0;
    
    console.log('AWaRe Share calculation results:', {
      totalRecords,
      watchCount,
      reserveCount,
      accessCount,
      otherCount,
      watchReserveCount,
      watchReservePercentage: watchReservePercentage.toFixed(1)
    });
    
    const awareShareData = {
      totalRecords: totalRecords || 0,
      watchCount,
      reserveCount,
      accessCount,
      otherCount,
      watchReserveCount,
      watchReservePercentage: watchReservePercentage.toFixed(1),
      distribution: [
        {
          category: 'WATCH',
          count: watchCount,
          percentage: totalRecords > 0 ? (watchCount / totalRecords * 100).toFixed(1) : '0.0'
        },
        {
          category: 'RESERVE', 
          count: reserveCount,
          percentage: totalRecords > 0 ? (reserveCount / totalRecords * 100).toFixed(1) : '0.0'
        },
        {
          category: 'ACCESS',
          count: accessCount,
          percentage: totalRecords > 0 ? (accessCount / totalRecords * 100).toFixed(1) : '0.0'
        },
        {
          category: 'OTHER',
          count: otherCount,
          percentage: totalRecords > 0 ? (otherCount / totalRecords * 100).toFixed(1) : '0.0'
        }
      ],
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning AWaRe Share data:', awareShareData);
    return c.json(awareShareData);
    
  } catch (error) {
    console.error('Error calculating AWaRe Share from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate AWaRe Share: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Targeted Therapy calculation endpoint - calculates proportion of TARGETED from AMU_HH table
app.get("/make-server-2267887d/amu-targeted-therapy", async (c) => {
  try {
    console.log('Targeted Therapy calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    let query = supabase.from('AMU_HH').select(`
      treatment,
      reason_in_notes,
      guideline_compliance,
      culture_to_lab_yesno,
      treatment_based_on_biomarker_d,
      is_a_stopreview_date_documente
    `, { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    console.log('Applying filters to AMU_HH table for Targeted Therapy calculation');
    
    // Define allowed filter columns (same as other endpoints)
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    // Apply comprehensive NULL filtering for all quality indicator fields to match quality indicators chart
    // This ensures the summary card and quality indicators chart use the same restrictive dataset
    query = query
      .not('reason_in_notes', 'is', null)
      .not('guideline_compliance', 'is', null)
      .not('culture_to_lab_yesno', 'is', null)
      .not('treatment', 'is', null)
      .not('treatment_based_on_biomarker_d', 'is', null)
      .not('is_a_stopreview_date_documente', 'is', null);
    
    const { data: filteredRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for Targeted Therapy:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records with complete quality indicator data:`, totalRecords);
    console.log('Sample treatment values:', filteredRecords?.slice(0, 10).map(r => r.treatment));
    console.log('Note: Using same restrictive dataset as quality indicators chart (all 6 fields must be non-NULL)');
    
    // Calculate targeted therapy distribution
    let targetedCount = 0;
    let empiricalCount = 0;
    let otherCount = 0;
    
    if (filteredRecords && filteredRecords.length > 0) {
      filteredRecords.forEach(record => {
        const treatment = record.treatment;
        if (treatment) {
          // STRICT VALIDATION: Exact case-sensitive match to align with quality indicators chart
          if (treatment === 'TARGETED') {
            targetedCount++;
          } else if (treatment === 'EMPIRICAL') {
            empiricalCount++;
          } else {
            otherCount++;
          }
        }
      });
    }
    
    const targetedPercentage = totalRecords > 0 ? (targetedCount / totalRecords * 100) : 0;
    
    console.log('Targeted Therapy calculation results:', {
      totalRecords,
      targetedCount,
      empiricalCount,
      otherCount,
      targetedPercentage: targetedPercentage.toFixed(1)
    });
    
    const targetedTherapyData = {
      totalRecords: totalRecords || 0,
      targetedCount,
      empiricalCount,
      otherCount,
      targetedPercentage: targetedPercentage.toFixed(1),
      distribution: [
        {
          category: 'TARGETED',
          count: targetedCount,
          percentage: totalRecords > 0 ? (targetedCount / totalRecords * 100).toFixed(1) : '0.0'
        },
        {
          category: 'EMPIRICAL', 
          count: empiricalCount,
          percentage: totalRecords > 0 ? (empiricalCount / totalRecords * 100).toFixed(1) : '0.0'
        },
        {
          category: 'OTHER',
          count: otherCount,
          percentage: totalRecords > 0 ? (otherCount / totalRecords * 100).toFixed(1) : '0.0'
        }
      ],
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning Targeted Therapy data:', targetedTherapyData);
    return c.json(targetedTherapyData);
    
  } catch (error) {
    console.error('Error calculating Targeted Therapy from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate Targeted Therapy: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Culture Sent to Lab calculation endpoint - calculates proportion of culture_to_lab_yesno = TRUE from AMU_HH table
app.get("/make-server-2267887d/amu-culture-lab", async (c) => {
  try {
    console.log('Culture Sent to Lab calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    let query = supabase.from('AMU_HH').select('culture_to_lab_yesno', { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    console.log('Applying filters to AMU_HH table for Culture Sent to Lab calculation');
    
    // Define allowed filter columns (same as other endpoints)
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    // Only get records where culture_to_lab_yesno field is not null
    query = query.not('culture_to_lab_yesno', 'is', null);
    
    const { data: filteredRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for Culture Sent to Lab:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records with culture_to_lab_yesno data:`, totalRecords);
    console.log('Sample culture_to_lab_yesno values:', filteredRecords?.slice(0, 10).map(r => r.culture_to_lab_yesno));
    
    // Calculate culture sent to lab distribution
    let cultureYesCount = 0;
    let cultureNoCount = 0;
    
    if (filteredRecords && filteredRecords.length > 0) {
      filteredRecords.forEach(record => {
        // STRICT VALIDATION: Only exact boolean true counts as culture sent to lab
        if (record.culture_to_lab_yesno === true) {
          cultureYesCount++;
        } else {
          cultureNoCount++;
        }
      });
    }
    
    const cultureLabPercentage = totalRecords > 0 ? (cultureYesCount / totalRecords * 100) : 0;
    
    console.log('Culture Sent to Lab calculation results:', {
      totalRecords,
      cultureYesCount,
      cultureNoCount,
      cultureLabPercentage: cultureLabPercentage.toFixed(1)
    });
    
    const cultureLabData = {
      totalRecords: totalRecords || 0,
      cultureYesCount,
      cultureNoCount,
      cultureLabPercentage: cultureLabPercentage.toFixed(1),
      distribution: [
        {
          category: 'CULTURE_SENT',
          count: cultureYesCount,
          percentage: totalRecords > 0 ? (cultureYesCount / totalRecords * 100).toFixed(1) : '0.0'
        },
        {
          category: 'NO_CULTURE', 
          count: cultureNoCount,
          percentage: totalRecords > 0 ? (cultureNoCount / totalRecords * 100).toFixed(1) : '0.0'
        }
      ],
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning Culture Sent to Lab data:', cultureLabData);
    return c.json(cultureLabData);
    
  } catch (error) {
    console.error('Error calculating Culture Sent to Lab from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate Culture Sent to Lab: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// STG Compliance calculation endpoint - calculates proportion of guideline_compliance = TRUE from AMU_HH table
app.get("/make-server-2267887d/amu-guideline-compliance", async (c) => {
  try {
    console.log('STG Compliance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    let query = supabase.from('AMU_HH').select('guideline_compliance', { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    console.log('Applying filters to AMU_HH table for STG Compliance calculation');
    
    // Define allowed filter columns (same as other endpoints)
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    // Only get records where guideline_compliance field is not null
    query = query.not('guideline_compliance', 'is', null);
    
    const { data: filteredRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for STG Compliance:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records with guideline_compliance data:`, totalRecords);
    console.log('Sample guideline_compliance values:', filteredRecords?.slice(0, 10).map(r => r.guideline_compliance));
    
    // Calculate guideline compliance distribution
    let compliantCount = 0;
    let nonCompliantCount = 0;
    
    if (filteredRecords && filteredRecords.length > 0) {
      filteredRecords.forEach(record => {
        const compliance = record.guideline_compliance;
        if (compliance !== null && compliance !== undefined) {
          // Strict logic: only accept boolean true (same as quality indicators endpoint)
          if (compliance === true) {
            compliantCount++;
          } else {
            nonCompliantCount++;
          }
        }
      });
    }
    
    const compliancePercentage = totalRecords > 0 ? (compliantCount / totalRecords * 100) : 0;
    
    console.log('STG Compliance calculation results:', {
      totalRecords,
      compliantCount,
      nonCompliantCount,
      compliancePercentage: compliancePercentage.toFixed(1)
    });
    
    const complianceData = {
      totalRecords: totalRecords || 0,
      compliantCount,
      nonCompliantCount,
      compliancePercentage: compliancePercentage.toFixed(1),
      distribution: [
        {
          category: 'COMPLIANT',
          count: compliantCount,
          percentage: totalRecords > 0 ? (compliantCount / totalRecords * 100).toFixed(1) : '0.0'
        },
        {
          category: 'NON_COMPLIANT', 
          count: nonCompliantCount,
          percentage: totalRecords > 0 ? (nonCompliantCount / totalRecords * 100).toFixed(1) : '0.0'
        }
      ],
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning STG Compliance data:', complianceData);
    return c.json(complianceData);
    
  } catch (error) {
    console.error('Error calculating STG Compliance from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate STG Compliance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// AWaRe distribution calculation endpoint - calculates distribution of Access, Watch, Reserve from AMU_HH table
app.get("/make-server-2267887d/amu-aware-distribution", async (c) => {
  try {
    console.log('AWaRe distribution calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    let query = supabase.from('AMU_HH').select('aware', { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    console.log('Applying filters to AMU_HH table for AWaRe distribution calculation');
    
    // Define allowed filter columns (same as other endpoints)
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    // Only get records where aware field is not null
    query = query.not('aware', 'is', null);
    
    const { data: filteredRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for AWaRe distribution:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records with AWaRe data:`, totalRecords);
    console.log('Sample AWaRe values:', filteredRecords?.slice(0, 10).map(r => r.aware));
    
    // Calculate AWaRe distribution
    let accessCount = 0;
    let watchCount = 0;
    let reserveCount = 0;
    let otherCount = 0;
    
    if (filteredRecords && filteredRecords.length > 0) {
      filteredRecords.forEach(record => {
        const aware = record.aware;
        if (aware !== null && aware !== undefined) {
          // Normalize case and handle different value formats
          const normalizedAware = typeof aware === 'string' ? aware.toUpperCase().trim() : aware.toString().toUpperCase().trim();
          
          // Classify AWaRe categories
          if (normalizedAware === 'ACCESS' || normalizedAware === 'A') {
            accessCount++;
          } else if (normalizedAware === 'WATCH' || normalizedAware === 'W') {
            watchCount++;
          } else if (normalizedAware === 'RESERVE' || normalizedAware === 'R') {
            reserveCount++;
          } else {
            otherCount++;
            console.log('Unrecognized AWaRe value:', aware, '-> normalized:', normalizedAware);
          }
        }
      });
    }
    
    const accessPercentage = totalRecords > 0 ? (accessCount / totalRecords * 100) : 0;
    const watchPercentage = totalRecords > 0 ? (watchCount / totalRecords * 100) : 0;
    const reservePercentage = totalRecords > 0 ? (reserveCount / totalRecords * 100) : 0;
    const otherPercentage = totalRecords > 0 ? (otherCount / totalRecords * 100) : 0;
    
    console.log('AWaRe distribution calculation results:', {
      totalRecords,
      accessCount,
      watchCount,
      reserveCount,
      otherCount,
      accessPercentage: accessPercentage.toFixed(1),
      watchPercentage: watchPercentage.toFixed(1),
      reservePercentage: reservePercentage.toFixed(1)
    });
    
    const awaReData = {
      totalRecords: totalRecords || 0,
      accessCount,
      watchCount,
      reserveCount,
      otherCount,
      distribution: [
        {
          name: 'Access',
          value: parseFloat(accessPercentage.toFixed(1)),
          count: accessCount,
          color: '#16a34a' // Green for Access
        },
        {
          name: 'Watch',
          value: parseFloat(watchPercentage.toFixed(1)),
          count: watchCount,
          color: '#eab308' // Yellow for Watch
        },
        {
          name: 'Reserve',
          value: parseFloat(reservePercentage.toFixed(1)),
          count: reserveCount,
          color: '#dc2626' // Red for Reserve
        }
      ],
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning AWaRe distribution data:', awaReData);
    return c.json(awaReData);
    
  } catch (error) {
    console.error('Error calculating AWaRe distribution from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate AWaRe distribution: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Quality indicators calculation endpoint - calculates proportion of TRUE values for 6 prescribing quality variables
app.get("/make-server-2267887d/amu-quality-indicators", async (c) => {
  try {
    console.log('Quality indicators calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    let query = supabase.from('AMU_HH').select(`
      reason_in_notes,
      guideline_compliance,
      culture_to_lab_yesno,
      treatment,
      treatment_based_on_biomarker_d,
      is_a_stopreview_date_documente
    `, { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    console.log('Applying filters to AMU_HH table for quality indicators calculation');
    
    // Define allowed filter columns (same as other endpoints)
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    // Apply NULL filtering for all quality indicator fields to ensure consistent calculations
    query = query
      .not('reason_in_notes', 'is', null)
      .not('guideline_compliance', 'is', null)
      .not('culture_to_lab_yesno', 'is', null)
      .not('treatment', 'is', null)
      .not('treatment_based_on_biomarker_d', 'is', null)
      .not('is_a_stopreview_date_documente', 'is', null);
    
    const { data: filteredRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for quality indicators:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records for quality indicators:`, totalRecords);
    console.log('Sample quality data:', filteredRecords?.slice(0, 5));
    
    // Calculate quality indicators percentages
    let reasonInNotesCount = 0;
    let guidelineComplianceCount = 0;
    let cultureTakenCount = 0;
    let targetedTherapyCount = 0;
    let biomarkerUsedCount = 0;
    let reviewDateCount = 0;
    
    if (filteredRecords && filteredRecords.length > 0) {
      filteredRecords.forEach(record => {
        // STRICT VALIDATION: Only exact boolean true counts as compliant (except Targeted Therapy)
        
        // Reason in Notes - reason_in_notes (strict boolean true only)
        if (record.reason_in_notes === true) reasonInNotesCount++;
        
        // Guideline Compliant - guideline_compliance (strict boolean true only)
        if (record.guideline_compliance === true) guidelineComplianceCount++;
        
        // Culture Taken - culture_to_lab_yesno (strict boolean true only)
        if (record.culture_to_lab_yesno === true) cultureTakenCount++;
        
        // Targeted Therapy - treatment (strict string "TARGETED" only)
        if (record.treatment === "TARGETED") targetedTherapyCount++;
        
        // Biomarker Used - treatment_based_on_biomarker_d (strict boolean true only)
        if (record.treatment_based_on_biomarker_d === true) biomarkerUsedCount++;
        
        // Review Date - is_a_stopreview_date_documente (strict boolean true only)
        if (record.is_a_stopreview_date_documente === true) reviewDateCount++;
      });
    }
    
    const reasonInNotesPercentage = totalRecords > 0 ? (reasonInNotesCount / totalRecords * 100) : 0;
    const guidelineCompliancePercentage = totalRecords > 0 ? (guidelineComplianceCount / totalRecords * 100) : 0;
    const cultureTakenPercentage = totalRecords > 0 ? (cultureTakenCount / totalRecords * 100) : 0;
    const targetedTherapyPercentage = totalRecords > 0 ? (targetedTherapyCount / totalRecords * 100) : 0;
    const biomarkerUsedPercentage = totalRecords > 0 ? (biomarkerUsedCount / totalRecords * 100) : 0;
    const reviewDatePercentage = totalRecords > 0 ? (reviewDateCount / totalRecords * 100) : 0;
    
    console.log('Quality indicators calculation results:', {
      totalRecords,
      reasonInNotesCount,
      guidelineComplianceCount,
      cultureTakenCount,
      targetedTherapyCount,
      biomarkerUsedCount,
      reviewDateCount,
      reasonInNotesPercentage: reasonInNotesPercentage.toFixed(1),
      guidelineCompliancePercentage: guidelineCompliancePercentage.toFixed(1),
      cultureTakenPercentage: cultureTakenPercentage.toFixed(1),
      targetedTherapyPercentage: targetedTherapyPercentage.toFixed(1),
      biomarkerUsedPercentage: biomarkerUsedPercentage.toFixed(1),
      reviewDatePercentage: reviewDatePercentage.toFixed(1)
    });
    
    const qualityData = {
      totalRecords: totalRecords || 0,
      indicators: [
        {
          subject: 'Reason in Notes',
          field: 'reason_in_notes',
          value: parseFloat(reasonInNotesPercentage.toFixed(1)),
          count: reasonInNotesCount,
          target: 80
        },
        {
          subject: 'Guideline Compliant',
          field: 'guideline_compliance',
          value: parseFloat(guidelineCompliancePercentage.toFixed(1)),
          count: guidelineComplianceCount,
          target: 80
        },
        {
          subject: 'Culture Taken',
          field: 'culture_to_lab_yesno',
          value: parseFloat(cultureTakenPercentage.toFixed(1)),
          count: cultureTakenCount,
          target: 80
        },
        {
          subject: 'Targeted Therapy',
          field: 'treatment',
          value: parseFloat(targetedTherapyPercentage.toFixed(1)),
          count: targetedTherapyCount,
          target: 80
        },
        {
          subject: 'Biomarker Used',
          field: 'treatment_based_on_biomarker_d',
          value: parseFloat(biomarkerUsedPercentage.toFixed(1)),
          count: biomarkerUsedCount,
          target: 80
        },
        {
          subject: 'Review Date',
          field: 'is_a_stopreview_date_documente',
          value: parseFloat(reviewDatePercentage.toFixed(1)),
          count: reviewDateCount,
          target: 80
        }
      ],
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning quality indicators data:', qualityData);
    return c.json(qualityData);
    
  } catch (error) {
    console.error('Error calculating quality indicators from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate quality indicators: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Facility compliance calculation endpoint - calculates how many facilities meet 80% aggregate compliance target
app.get("/make-server-2267887d/amu-facility-compliance", async (c) => {
  try {
    console.log('Facility compliance calculation endpoint called');
    const filters = c.req.query();
    console.log('Filters received:', filters);
    
    // Build query for AMU_HH table
    let query = supabase
      .from('AMU_HH')
      .select(`
        name,
        reason_in_notes,
        guideline_compliance,
        culture_to_lab_yesno,
        treatment,
        treatment_based_on_biomarker_d,
        is_a_stopreview_date_documente
      `);
    
    // Apply filters - only include columns that exist in AMU_HH table
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    const { data: records, error } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for facility compliance:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total records for facility compliance:`, records?.length || 0);
    
    // Group by facility and calculate compliance for each
    const facilityCompliance: Record<string, {
      name: string;
      totalRecords: number;
      indicators: {
        reasonInNotes: number;
        guidelineCompliant: number;
        cultureTaken: number;
        targetedTherapy: number;
        biomarkerUsed: number;
        reviewDate: number;
      };
      aggregateScore: number;
    }> = {};
    
    if (records && records.length > 0) {
      records.forEach(record => {
        const facilityName = record.name || 'Unknown Facility';
        
        if (!facilityCompliance[facilityName]) {
          facilityCompliance[facilityName] = {
            name: facilityName,
            totalRecords: 0,
            indicators: {
              reasonInNotes: 0,
              guidelineCompliant: 0,
              cultureTaken: 0,
              targetedTherapy: 0,
              biomarkerUsed: 0,
              reviewDate: 0
            },
            aggregateScore: 0
          };
        }
        
        facilityCompliance[facilityName].totalRecords++;
        
        // Calculate individual indicator compliance for this record
        const indicators = facilityCompliance[facilityName].indicators;
        
        // Reason in Notes (reason_in_notes not null/empty)
        if (record.reason_in_notes && record.reason_in_notes.toString().trim() !== '') {
          indicators.reasonInNotes++;
        }
        
        // Guideline Compliant
        if (record.guideline_compliance === true || record.guideline_compliance === 'true' || 
            record.guideline_compliance === 1 || record.guideline_compliance === '1' ||
            (typeof record.guideline_compliance === 'string' && record.guideline_compliance.toUpperCase() === 'YES')) {
          indicators.guidelineCompliant++;
        }
        
        // Culture Taken
        if (record.culture_to_lab_yesno === true || record.culture_to_lab_yesno === 'true' || 
            record.culture_to_lab_yesno === 'Yes' || record.culture_to_lab_yesno === 'YES') {
          indicators.cultureTaken++;
        }
        
        // Targeted Therapy (treatment = "TARGETED")
        if (record.treatment === 'TARGETED') {
          indicators.targetedTherapy++;
        }
        
        // Biomarker Used
        if (record.treatment_based_on_biomarker_d === true || record.treatment_based_on_biomarker_d === 'true' ||
            record.treatment_based_on_biomarker_d === 'Yes' || record.treatment_based_on_biomarker_d === 'YES') {
          indicators.biomarkerUsed++;
        }
        
        // Review Date
        if (record.is_a_stopreview_date_documente === true || record.is_a_stopreview_date_documente === 'true' ||
            record.is_a_stopreview_date_documente === 'Yes' || record.is_a_stopreview_date_documente === 'YES') {
          indicators.reviewDate++;
        }
      });
    }
    
    // Calculate aggregate compliance scores for each facility
    const facilitiesArray = Object.values(facilityCompliance);
    let facilitiesMeetingTarget = 0;
    
    facilitiesArray.forEach(facility => {
      if (facility.totalRecords > 0) {
        const percentages = [
          (facility.indicators.reasonInNotes / facility.totalRecords) * 100,
          (facility.indicators.guidelineCompliant / facility.totalRecords) * 100,
          (facility.indicators.cultureTaken / facility.totalRecords) * 100,
          (facility.indicators.targetedTherapy / facility.totalRecords) * 100,
          (facility.indicators.biomarkerUsed / facility.totalRecords) * 100,
          (facility.indicators.reviewDate / facility.totalRecords) * 100
        ];
        
        // Calculate mean compliance across all 6 indicators
        facility.aggregateScore = percentages.reduce((sum, p) => sum + p, 0) / percentages.length;
        
        // Check if facility meets 80% target
        if (facility.aggregateScore >= 80) {
          facilitiesMeetingTarget++;
        }
      }
    });
    
    console.log('Facility compliance calculation results:', {
      totalFacilities: facilitiesArray.length,
      facilitiesMeetingTarget,
      facilitiesDetails: facilitiesArray.map(f => ({
        name: f.name,
        records: f.totalRecords,
        score: f.aggregateScore.toFixed(1)
      }))
    });
    
    const complianceData = {
      totalFacilities: facilitiesArray.length,
      facilitiesMeetingTarget,
      facilitiesNotMeetingTarget: facilitiesArray.length - facilitiesMeetingTarget,
      targetPercentage: facilitiesArray.length > 0 ? (facilitiesMeetingTarget / facilitiesArray.length * 100).toFixed(1) : '0.0',
      facilityDetails: facilitiesArray.map(facility => ({
        name: facility.name,
        totalRecords: facility.totalRecords,
        aggregateScore: facility.aggregateScore.toFixed(1),
        meetingTarget: facility.aggregateScore >= 80,
        indicators: {
          reasonInNotes: facility.totalRecords > 0 ? ((facility.indicators.reasonInNotes / facility.totalRecords) * 100).toFixed(1) : '0.0',
          guidelineCompliant: facility.totalRecords > 0 ? ((facility.indicators.guidelineCompliant / facility.totalRecords) * 100).toFixed(1) : '0.0',
          cultureTaken: facility.totalRecords > 0 ? ((facility.indicators.cultureTaken / facility.totalRecords) * 100).toFixed(1) : '0.0',
          targetedTherapy: facility.totalRecords > 0 ? ((facility.indicators.targetedTherapy / facility.totalRecords) * 100).toFixed(1) : '0.0',
          biomarkerUsed: facility.totalRecords > 0 ? ((facility.indicators.biomarkerUsed / facility.totalRecords) * 100).toFixed(1) : '0.0',
          reviewDate: facility.totalRecords > 0 ? ((facility.indicators.reviewDate / facility.totalRecords) * 100).toFixed(1) : '0.0'
        }
      })),
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning facility compliance data:', complianceData);
    return c.json(complianceData);
    
  } catch (error) {
    console.error('Error calculating facility compliance from AMU_HH:', error);
    return c.json({ 
      error: `Failed to calculate facility compliance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Endpoint to get indication data from AMU_HH table
app.get("/make-server-2267887d/amu-indication-data", async (c) => {
  try {
    console.log('Fetching indication data from AMU_HH table...');
    
    // Get query parameters for filtering
    const url = new URL(c.req.url);
    const viewMode = url.searchParams.get('viewMode') || 'sub'; // 'main' or 'sub'
    
    // Parse filter parameters
    const filterParams: Record<string, string> = {};
    for (const [key, value] of url.searchParams.entries()) {
      if (key !== 'viewMode') {
        filterParams[key] = value;
      }
    }
    
    console.log('Filter parameters:', filterParams);
    console.log('View mode:', viewMode);
    
    // Build the query
    let query = supabase
      .from('AMU_HH')
      .select('indication, name') // Include facility name for grouping
      .not('indication', 'is', null);
    
    // Apply filters
    Object.entries(filterParams).forEach(([key, value]) => {
      if (value && value !== 'all') {
        query = query.eq(key, value);
      }
    });

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching indication data:', error);
      return c.json({ 
        error: `Database error: ${error.message}`,
        dataSource: 'error'
      }, 500);
    }

    if (!data || data.length === 0) {
      console.log('No indication data found');
      return c.json({
        totalRecords: 0,
        data: [],
        dataSource: 'real_supabase_table',
        tableName: 'AMU_HH',
        timestamp: new Date().toISOString()
      });
    }

    console.log(`Found ${data.length} indication records`);

    // Define indication category mappings
    const indicationMappings = {
      // Community-Acquired Infections (CAI)
      'CAI': ['CAI', 'Community-acquired infection', 'Community acquired infection'],
      // Hospital-Acquired Infections (HAI)  
      'HAI': ['HAI', 'Hospital-acquired infection', 'Hospital acquired infection', 'Healthcare associated infection'],
      // Surgical Prophylaxis (SP)
      'SP': ['SP', 'Surgical prophylaxis', 'Surgical prevention', 'Pre-operative prophylaxis'],
      // Medical Prophylaxis (MP)
      'MP': ['MP', 'Medical prophylaxis', 'Medical prevention', 'Non-surgical prophylaxis'],
      // Other (OTH)
      'OTH': ['OTH', 'Other', 'Other indication', 'Miscellaneous'],
      // Unknown (UNK)
      'UNK': ['UNK', 'Unknown', 'Not specified', 'Unclear', '']
    };

    // Function to categorize indication
    const categorizeIndication = (indication: string): string => {
      if (!indication) return 'UNK';
      
      const normalizedIndication = indication.toLowerCase().trim();
      
      for (const [mainCategory, subCategories] of Object.entries(indicationMappings)) {
        if (subCategories.some(sub => normalizedIndication.includes(sub.toLowerCase()))) {
          return mainCategory;
        }
      }
      
      // If no match found, try to match common patterns
      if (normalizedIndication.includes('community') || normalizedIndication.includes('ambulatory')) {
        return 'CAI';
      } else if (normalizedIndication.includes('hospital') || normalizedIndication.includes('nosocomial')) {
        return 'HAI';
      } else if (normalizedIndication.includes('surgical') || normalizedIndication.includes('operation')) {
        return 'SP';
      } else if (normalizedIndication.includes('prophyl') || normalizedIndication.includes('prevent')) {
        return 'MP';
      } else {
        return 'OTH';
      }
    };

    // Process data based on view mode
    let processedData: Array<{ name: string; value: number; color: string; count: number }> = [];
    
    if (viewMode === 'main') {
      // Aggregate to main categories
      const mainCategoryCounts: Record<string, number> = {
        'CAI': 0,
        'HAI': 0, 
        'SP': 0,
        'MP': 0,
        'OTH': 0,
        'UNK': 0
      };

      data.forEach(record => {
        const mainCategory = categorizeIndication(record.indication);
        mainCategoryCounts[mainCategory]++;
      });

      const total = data.length;
      const colors = {
        'CAI': '#3b82f6',
        'HAI': '#ef4444', 
        'SP': '#16a34a',
        'MP': '#8b5cf6',
        'OTH': '#f59e0b',
        'UNK': '#6b7280'
      };

      const categoryNames = {
        'CAI': 'Community-Acquired Infections',
        'HAI': 'Hospital-Acquired Infections',
        'SP': 'Surgical Prophylaxis', 
        'MP': 'Medical Prophylaxis',
        'OTH': 'Other Indications',
        'UNK': 'Unknown/Unspecified'
      };

      processedData = Object.entries(mainCategoryCounts)
        .filter(([_, count]) => count > 0)
        .map(([category, count]) => ({
          name: categoryNames[category as keyof typeof categoryNames],
          value: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
          color: colors[category as keyof typeof colors],
          count
        }))
        .sort((a, b) => b.value - a.value);

    } else {
      // Show detailed sub-categories
      const indicationCounts: Record<string, number> = {};
      
      data.forEach(record => {
        const indication = record.indication || 'Unknown';
        indicationCounts[indication] = (indicationCounts[indication] || 0) + 1;
      });

      const total = data.length;
      const sortedIndications = Object.entries(indicationCounts)
        .sort(([,a], [,b]) => b - a);

      // Assign colors dynamically
      const colors = [
        '#3b82f6', '#ef4444', '#16a34a', '#8b5cf6', '#f59e0b', 
        '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1',
        '#14b8a6', '#f43f5e', '#a3a3a3', '#65a30d', '#dc2626'
      ];

      processedData = sortedIndications.map(([indication, count], index) => ({
        name: indication,
        value: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
        color: colors[index % colors.length],
        count
      }));
    }

    const response = {
      totalRecords: data.length,
      data: processedData,
      viewMode,
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };

    console.log('Returning indication data:', response);
    return c.json(response);

  } catch (error) {
    console.error('Error fetching indication data from AMU_HH:', error);
    return c.json({ 
      error: `Failed to fetch indication data: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Endpoint to get prophylaxis profile data from AMU_HH table
app.get("/make-server-2267887d/amu-prophylaxis-profile", async (c) => {
  try {
    console.log('=== Prophylaxis Profile Endpoint Called Successfully ===');
    console.log('Request URL:', c.req.url);
    console.log('Request method:', c.req.method);
    
    const filters = c.req.query();
    console.log('Query parameters received:', filters);

    // Build the base query
    let query = supabase
      .from('AMU_HH')
      .select('indication, name');

    // Define allowed filter columns
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];

    // Apply filters from query parameters
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });

    const { data: amuData, error } = await query;

    if (error) {
      console.error('Database error:', error);
      throw new Error(`Database query failed: ${error.message}`);
    }

    if (!amuData || amuData.length === 0) {
      console.log('No AMU_HH data found');
      return c.json({
        totalRecords: 0,
        shareData: [
          { name: 'Prophylaxis', value: 0, color: '#8b5cf6', count: 0 },
          { name: 'Other Rx', value: 0, color: '#e5e7eb', count: 0 }
        ],
        typeData: [
          { name: 'Surgical Prophylaxis', value: 0, color: '#16a34a', count: 0 },
          { name: 'Medical Prophylaxis', value: 0, color: '#2563eb', count: 0 }
        ],
        facilityName: 'All Facilities'
      });
    }

    console.log(`Found ${amuData.length} AMU_HH records`);

    // Analyze indication data
    const totalRecords = amuData.length;
    
    // Count prophylaxis vs non-prophylaxis
    // Prophylaxis includes: MP, SP1, SP2, SP3
    const prophylaxisIndicators = ['MP', 'SP1', 'SP2', 'SP3'];
    const prophylaxisRecords = amuData.filter(record => 
      prophylaxisIndicators.includes(record.indication)
    );
    const nonProphylaxisRecords = amuData.filter(record => 
      !prophylaxisIndicators.includes(record.indication)
    );

    // Count MP vs SP within prophylaxis
    const medicalProphylaxis = prophylaxisRecords.filter(record => record.indication === 'MP');
    const surgicalProphylaxis = prophylaxisRecords.filter(record => 
      ['SP1', 'SP2', 'SP3'].includes(record.indication)
    );

    // Calculate percentages for share data
    const prophylaxisPercentage = totalRecords > 0 ? 
      Math.round((prophylaxisRecords.length / totalRecords) * 100 * 10) / 10 : 0;
    const nonProphylaxisPercentage = totalRecords > 0 ? 
      Math.round((nonProphylaxisRecords.length / totalRecords) * 100 * 10) / 10 : 0;

    // Calculate percentages for type data (within prophylaxis)
    const medicalPercentage = prophylaxisRecords.length > 0 ? 
      Math.round((medicalProphylaxis.length / prophylaxisRecords.length) * 100 * 10) / 10 : 0;
    const surgicalPercentage = prophylaxisRecords.length > 0 ? 
      Math.round((surgicalProphylaxis.length / prophylaxisRecords.length) * 100 * 10) / 10 : 0;

    // Determine facility name
    const facilityName = filters.name || 'All Facilities';

    const response = {
      totalRecords,
      shareData: [
        { 
          name: 'Prophylaxis', 
          value: prophylaxisPercentage, 
          color: '#8b5cf6', 
          count: prophylaxisRecords.length 
        },
        { 
          name: 'Other Rx', 
          value: nonProphylaxisPercentage, 
          color: '#e5e7eb', 
          count: nonProphylaxisRecords.length 
        }
      ],
      typeData: [
        { 
          name: 'Medical Prophylaxis', 
          value: medicalPercentage, 
          color: '#2563eb', 
          count: medicalProphylaxis.length 
        },
        { 
          name: 'Surgical Prophylaxis', 
          value: surgicalPercentage, 
          color: '#16a34a', 
          count: surgicalProphylaxis.length 
        }
      ],
      facilityName
    };

    console.log('Returning prophylaxis profile data:', response);
    return c.json(response);

  } catch (error) {
    console.error('=== Prophylaxis Profile Endpoint Error ===');
    console.error('Error details:', error);
    console.error('Error message:', error?.message);
    console.error('Error stack:', error?.stack);
    
    const errorMessage = error?.message || error?.toString() || 'Unknown error occurred';
    
    return c.json({ 
      error: `Failed to fetch prophylaxis profile data: ${errorMessage}`,
      timestamp: new Date().toISOString(),
      endpoint: 'amu-prophylaxis-profile'
    }, 500);
  }
});

// Endpoint to get diagnosis profile data from AMU_HH table
app.get("/make-server-2267887d/amu-diagnosis-profile", async (c) => {
  try {
    console.log('=== Diagnosis Profile Endpoint Called Successfully ===');
    console.log('Request URL:', c.req.url);
    console.log('Request method:', c.req.method);
    
    const filters = c.req.query();
    console.log('Query parameters received:', filters);

    // Extract view type (diagnosis or site) from query parameters
    const viewType = filters.view_type || 'diagnosis';
    const columnToQuery = viewType === 'site' ? 'diagnosis_site' : 'diagnosis';
    
    console.log(`Querying by ${viewType} using column: ${columnToQuery}`);

    // Build the base query
    let query = supabase
      .from('AMU_HH')
      .select(`${columnToQuery}, name`);

    // Define allowed filter columns
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];

    // Apply filters from query parameters (exclude view_type)
    Object.entries(filters).forEach(([key, value]) => {
      if (key !== 'view_type' && allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });

    const { data: amuData, error } = await query;

    if (error) {
      console.error('Database error:', error);
      throw new Error(`Database query failed: ${error.message}`);
    }

    if (!amuData || amuData.length === 0) {
      console.log('No AMU_HH data found');
      return c.json({
        totalRecords: 0,
        data: [],
        facilityName: 'All Facilities',
        viewType,
        columnQueried: columnToQuery
      });
    }

    console.log(`Found ${amuData.length} AMU_HH records`);

    // Analyze diagnosis data
    const totalRecords = amuData.length;
    
    // Count occurrences of each diagnosis/site
    const counts: Record<string, number> = {};
    amuData.forEach(record => {
      const value = record[columnToQuery];
      if (value) {
        counts[value] = (counts[value] || 0) + 1;
      }
    });

    // Convert to percentages and sort by count (descending)
    const diagnosisData = Object.entries(counts)
      .map(([name, count]) => ({
        name,
        count,
        value: Math.round((count / totalRecords) * 100 * 10) / 10
      }))
      .sort((a, b) => b.count - a.count);

    // Return all diagnosis data (no "Others" grouping for comprehensive chart display)
    let finalData = diagnosisData;

    // Extended color palette to handle many individual slices
    const colors = [
      '#3b82f6', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b',
      '#ef4444', '#84cc16', '#f97316', '#a855f7', '#14b8a6',
      '#6366f1', '#ec4899', '#22d3ee', '#65a30d', '#ca8a04',
      '#dc2626', '#9333ea', '#0891b2', '#059669', '#d97706',
      '#7c3aed', '#be123c', '#0284c7', '#047857', '#b45309',
      '#991b1b', '#581c87', '#0369a1', '#065f46', '#92400e',
      '#7f1d1d', '#4c1d95', '#075985', '#064e3b', '#78350f',
      '#6b7280', '#4b5563', '#374151', '#1f2937', '#111827',
      '#fbbf24', '#fb923c', '#f87171', '#c084fc', '#60a5fa'
    ];

    finalData = finalData.map((item, index) => ({
      ...item,
      color: colors[index % colors.length]
    }));

    // Determine facility name
    const facilityName = filters.name || 'All Facilities';

    const response = {
      totalRecords,
      data: finalData,
      facilityName,
      viewType,
      columnQueried: columnToQuery
    };

    console.log('Returning diagnosis profile data:', response);
    return c.json(response);

  } catch (error) {
    console.error('=== Diagnosis Profile Endpoint Error ===');
    console.error('Error details:', error);
    console.error('Error message:', error?.message);
    console.error('Error stack:', error?.stack);
    
    const errorMessage = error?.message || error?.toString() || 'Unknown error occurred';
    
    return c.json({ 
      error: `Failed to fetch diagnosis profile data: ${errorMessage}`,
      timestamp: new Date().toISOString(),
      endpoint: 'amu-diagnosis-profile'
    }, 500);
  }
});

// Endpoint to get the most recent created_at timestamp from AMU_HH table
app.get("/make-server-2267887d/amu-last-updated", async (c) => {
  try {
    console.log('=== AMU Last Updated Timestamp Endpoint Called ===');
    console.log('Request headers:', Object.fromEntries(c.req.raw.headers.entries()));
    
    // Query for the most recent record based on created_at timestamp
    const { data, error } = await supabase
      .from('AMU_HH')
      .select('created_at')
      .order('created_at', { ascending: false })
      .limit(1);

    if (error) {
      console.error('Error querying AMU_HH for most recent created_at:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }

    if (!data || data.length === 0) {
      console.log('No records found in AMU_HH table');
      return c.json({
        lastUpdated: null,
        message: 'No data available',
        success: true
      });
    }

    const mostRecentRecord = data[0];
    const lastUpdated = mostRecentRecord.created_at;

    console.log('Most recent created_at timestamp found:', lastUpdated);
    
    // Get total record count for additional info
    const { count, error: countError } = await supabase
      .from('AMU_HH')
      .select('*', { count: 'exact', head: true });

    if (countError) {
      console.log('Could not get record count, but timestamp query succeeded');
    }
    
    return c.json({
      lastUpdated: lastUpdated,
      timestampSource: 'created_at',
      totalRecords: count || 'unknown',
      tableInfo: 'AMU_HH',
      success: true
    });

  } catch (error) {
    console.error('=== AMU Last Updated Endpoint Error ===');
    console.error('Error details:', error);
    console.error('Error type:', typeof error);
    console.error('Error message:', error?.message);
    console.error('Error stack:', error?.stack);
    
    return c.json({
      error: `Failed to fetch last updated timestamp: ${error?.message || 'Unknown error'}`,
      lastUpdated: null,
      success: false,
      errorType: typeof error
    }, 500);
  }
});

// Helper function to get hospital name
const getHospitalName = (hospitalCode: string) => {
  const hospitalMap: Record<string, string> = {
    'eastern_regional': 'Eastern Regional Hospital',
    'korle_bu': 'Korle Bu University Teaching Hospital',
    'komfo_anokye': 'Komfo Anokye Teaching Hospital',
    'ridge': 'Ridge Hospital',
    '37_military': '37 Military Hospital'
  };
  
  return hospitalMap[hospitalCode] || 'All Hospitals';
};

// Endpoint to get sex prevalence data (antibiotic_yn === TRUE by sex) from AMU_HH table
app.get("/make-server-2267887d/amu-sex-prevalence", async (c) => {
  try {
    console.log('=== Sex Prevalence Endpoint Called ===');
    console.log('Request URL:', c.req.url);
    
    const filters = c.req.query();
    console.log('Query parameters received:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    // Base query to get sex and antibiotic_yn data
    let query = supabase
      .from('AMU_HH')
      .select('sex, antibiotic_yn', { count: 'exact' });
    
    // Apply dynamic filters to AMU_HH table
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    const { data, error, count } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for sex prevalence:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total filtered records:`, count);
    console.log('Sample records:', data?.slice(0, 5));
    
    // Process data by sex
    const sexStats: Record<'M' | 'F', {
      totalPatients: number;
      patientsWithAntibiotics: number;
      prevalenceRate: number;
    }> = {
      'M': { totalPatients: 0, patientsWithAntibiotics: 0, prevalenceRate: 0 },
      'F': { totalPatients: 0, patientsWithAntibiotics: 0, prevalenceRate: 0 }
    };
    
    if (data && data.length > 0) {
      data.forEach(record => {
        const sex = record.sex;
        const hasAntibiotics = record.antibiotic_yn === true || record.antibiotic_yn === 'true' || record.antibiotic_yn === 1;
        
        if (sex === 'M' || sex === 'F') {
          sexStats[sex].totalPatients++;
          if (hasAntibiotics) {
            sexStats[sex].patientsWithAntibiotics++;
          }
        }
      });
      
      // Calculate prevalence rates
      Object.keys(sexStats).forEach(sex => {
        const stats = sexStats[sex as 'M' | 'F'];
        if (stats.totalPatients > 0) {
          stats.prevalenceRate = (stats.patientsWithAntibiotics / stats.totalPatients) * 100;
        }
      });
    }
    
    console.log('Sex prevalence calculation results:', sexStats);
    
    // Convert to response format
    const sexData = Object.entries(sexStats).map(([sex, stats]) => ({
      sex: sex as 'M' | 'F',
      totalPatients: stats.totalPatients,
      patientsWithAntibiotics: stats.patientsWithAntibiotics,
      prevalenceRate: stats.prevalenceRate
    }));
    
    const response = {
      totalRecords: count || 0,
      sexData,
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning sex prevalence data:', response);
    return c.json(response);
    
  } catch (error) {
    console.error('=== Sex Prevalence Endpoint Error ===');
    console.error('Error details:', error);
    console.error('Error message:', error?.message);
    console.error('Error stack:', error?.stack);
    
    const errorMessage = error?.message || error?.toString() || 'Unknown error occurred';
    
    return c.json({
      error: `Failed to fetch sex prevalence data: ${errorMessage}`,
      timestamp: new Date().toISOString(),
      endpoint: 'amu-sex-prevalence'
    }, 500);
  }
});

// Endpoint to get sex distribution for patients with antibiotic_yn === TRUE from AMU_HH table
app.get("/make-server-2267887d/amu-sex-distribution", async (c) => {
  try {
    console.log('=== AMU Sex Distribution Endpoint Called ===');
    console.log('Request URL:', c.req.url);
    
    const filters = c.req.query();
    console.log('Query parameters received:', filters);
    
    // Check AMU_HH table
    await checkAMUTable();
    
    // Base query to get sex data for patients with antibiotics only
    let query = supabase
      .from('AMU_HH')
      .select('sex', { count: 'exact' })
      .eq('antibiotic_yn', true); // Only patients with antibiotics
    
    // Apply dynamic filters to AMU_HH table
    const allowedFilterColumns = [
      'age_cat', 'antibiotic_yn', 'antimicrobial_name', 'atc2', 'atc3', 'atc4', 'atc5',
      'aware', 'biomarker', 'biomarker_fluid', 'county', 'culture_to_lab_bal',
      'culture_to_lab_blood', 'culture_to_lab_cerebrospin_flu', 'culture_to_lab_other',
      'culture_to_lab_sputum', 'culture_to_lab_stool', 'culture_to_lab_urine',
      'culture_to_lab_wound', 'culture_to_lab_yesno', 'dept_name', 'dept_type',
      'diagnosis', 'diagnosis_code', 'diagnosis_site', 'district', 'guideline_compliance',
      'indication', 'is_a_stopreview_date_documente', 'main_dept', 'mccabe_score',
      'mixed_dept', 'name', 'reason_in_notes', 'route', 'sex', 'sub_dept', 'subtype',
      'teaching', 'treatment', 'treatment_based_on_biomarker_d', 'validated', 'year_of_survey'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    const { data, error, count } = await query;
    
    if (error) {
      console.error('Error querying AMU_HH data for sex distribution:', error);
      throw new Error(`Failed to query AMU_HH table: ${error.message}`);
    }
    
    console.log(`Total AMU patients (with antibiotics):`, count);
    console.log('Sample records:', data?.slice(0, 5));
    
    // Count patients by sex
    const sexCounts: Record<string, number> = {};
    
    if (data && data.length > 0) {
      data.forEach(record => {
        const sex = record.sex || 'Unknown';
        sexCounts[sex] = (sexCounts[sex] || 0) + 1;
      });
    }
    
    console.log('Sex distribution counts:', sexCounts);
    
    // Convert to response format
    const sexDistribution = Object.entries(sexCounts).map(([sex, count]) => ({
      sex,
      count
    }));
    
    const response = {
      totalRecords: count || 0,
      sexDistribution,
      dataSource: 'real_supabase_table',
      tableName: 'AMU_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning AMU sex distribution data:', response);
    return c.json(response);
    
  } catch (error) {
    console.error('=== AMU Sex Distribution Endpoint Error ===');
    console.error('Error details:', error);
    console.error('Error message:', error?.message);
    console.error('Error stack:', error?.stack);
    
    const errorMessage = error?.message || error?.toString() || 'Unknown error occurred';
    
    return c.json({
      error: `Failed to fetch AMU sex distribution data: ${errorMessage}`,
      timestamp: new Date().toISOString(),
      endpoint: 'amu-sex-distribution'
    }, 500);
  }
});

// AMR_HH total records count endpoint
app.get("/make-server-2267887d/amr-hh-total", async (c) => {
  try {
    console.log('AMR_HH total records endpoint called');
    
    // Check AMR_HH table (different from AMU_HH)
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Get unique organism count from AMR_HH table
    const { data: organisms, error } = await supabase
      .from('AMR_HH')
      .select('ORGANISM')
      .not('ORGANISM', 'is', null);
    
    if (error) {
      console.error('Error fetching organisms from AMR_HH table:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Calculate unique organisms
    const uniqueOrganisms = new Set(organisms?.map(record => record.ORGANISM) || []);
    const uniqueCount = uniqueOrganisms.size;
    
    console.log(`AMR_HH table unique organisms: ${uniqueCount}`);
    console.log('Sample organisms:', Array.from(uniqueOrganisms).slice(0, 10));
    
    return c.json({
      success: true,
      total: uniqueCount,
      tableName: 'AMR_HH',
      field: 'ORGANISM',
      dataType: 'unique_count',
      sampleOrganisms: Array.from(uniqueOrganisms).slice(0, 10),
      dataSource: 'real_supabase_table',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error fetching AMR_HH total count:', error);
    return c.json({ 
      success: false,
      error: `Failed to get AMR_HH total count: ${error.message}`,
      total: 0
    }, 500);
  }
});

// AMR_HH total isolates count endpoint (bacterial isolates from resistance surveillance)
app.get("/make-server-2267887d/amr-hh-isolates-total", async (c) => {
  try {
    console.log('AMR_HH total isolates endpoint called');
    
    // Verify table exists and is accessible
    console.log('Checking AMR_HH table accessibility for total isolates...');
    
    // Get total record count from AMR_HH table (actual bacterial isolates)
    const { count, error } = await supabase
      .from('AMR_HH')
      .select('*', { count: 'exact', head: true });
    
    if (error) {
      console.error('Error counting AMR_HH isolate records:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`AMR_HH table total isolates: ${count}`);
    return c.json({
      success: true,
      total: count || 0,
      tableName: 'AMR_HH',
      dataType: 'total_isolates',
      dataSource: 'real_supabase_table',
      description: 'Total bacterial isolates from resistance surveillance',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error fetching AMR_HH total isolates:', error);
    return c.json({ 
      success: false,
      error: `Failed to get AMR_HH total isolates: ${error.message}`,
      total: 0
    }, 500);
  }
});

// AMR_HH unique institutions count endpoint
app.get("/make-server-2267887d/amr-hh-institutions", async (c) => {
  try {
    console.log('AMR_HH unique institutions endpoint called');
    
    // Get unique institution values from AMR_HH table
    const { data: institutions, error } = await supabase
      .from('AMR_HH')
      .select('INSTITUT')
      .not('INSTITUT', 'is', null);
    
    if (error) {
      console.error('Error fetching institutions from AMR_HH table:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Calculate unique institutions
    const uniqueInstitutions = new Set(institutions?.map(record => record.INSTITUT) || []);
    const uniqueCount = uniqueInstitutions.size;
    
    console.log(`AMR_HH table unique institutions: ${uniqueCount}`);
    console.log('Sample institutions:', Array.from(uniqueInstitutions).slice(0, 10));
    
    return c.json({
      success: true,
      total: uniqueCount,
      tableName: 'AMR_HH',
      field: 'INSTITUT',
      dataType: 'unique_institutions',
      sampleInstitutions: Array.from(uniqueInstitutions).slice(0, 10),
      dataSource: 'real_supabase_table',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error fetching AMR_HH institutions count:', error);
    return c.json({ 
      success: false,
      error: `Failed to get AMR_HH institutions count: ${error.message}`,
      total: 0
    }, 500);
  }
});

// AMR_HH top organisms by specimen count endpoint
app.get("/make-server-2267887d/amr-hh-top-organisms", async (c) => {
  try {
    console.log('AMR_HH top organisms endpoint called');
    
    // Get all organism values from AMR_HH table
    const { data: organisms, error } = await supabase
      .from('AMR_HH')
      .select('ORGANISM')
      .not('ORGANISM', 'is', null);
    
    if (error) {
      console.error('Error fetching organisms from AMR_HH table:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Count frequency of each organism
    const organismCounts = new Map<string, number>();
    organisms?.forEach(record => {
      const organism = record.ORGANISM;
      if (organism) {
        organismCounts.set(organism, (organismCounts.get(organism) || 0) + 1);
      }
    });
    
    // Sort by count and get top 5
    const sortedOrganisms = Array.from(organismCounts.entries())
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([organism, count]) => ({ organism, count }));
    
    console.log(`AMR_HH table top organisms:`, sortedOrganisms);
    
    return c.json({
      success: true,
      topOrganisms: sortedOrganisms,
      totalOrganismRecords: organisms?.length || 0,
      uniqueOrganisms: organismCounts.size,
      tableName: 'AMR_HH',
      field: 'ORGANISM',
      dataType: 'top_organisms_by_count',
      dataSource: 'real_supabase_table',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error fetching AMR_HH top organisms:', error);
    return c.json({ 
      success: false,
      error: `Failed to get AMR_HH top organisms: ${error.message}`,
      topOrganisms: []
    }, 500);
  }
});

// A. Baumannii Carbapenems resistance calculation endpoint  
app.get("/make-server-2267887d/amr-abaumannii-carbapenems-resistance", async (c) => {
  try {
    console.log('A. Baumannii Carbapenems resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get A. baumannii isolates (ORGANISM = 'ac-')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, MEM_ND10, ETP_ND10', { count: 'exact' })
      .eq('ORGANISM', 'ac-'); // Organism filter for A. baumannii
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: abaumanniiRecords, count: totalAbaumanniiRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for A. baumannii carbapenem resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total A. baumannii isolates (ORGANISM='ac-'):`, totalAbaumanniiRecords);
    console.log('Sample A. baumannii records:', abaumanniiRecords?.slice(0, 3));
    
    // Calculate carbapenem resistance
    // Count isolates where any of MEM_ND10, ETP_ND10 equals 'R' (case-insensitive)
    let resistantCarbapenemCount = 0;
    
    if (abaumanniiRecords && abaumanniiRecords.length > 0) {
      abaumanniiRecords.forEach(record => {
        const mem = record.MEM_ND10;
        const etp = record.ETP_ND10;
        
        // Check if any of the carbapenem antibiotics show resistance (case-insensitive 'R')
        // Ignore blanks/NULL values
        const isResistant = [mem, etp].some(value => 
          value && typeof value === 'string' && value.toUpperCase() === 'R'
        );
        
        if (isResistant) {
          resistantCarbapenemCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalAbaumanniiRecords > 0 ? 
      (resistantCarbapenemCount / totalAbaumanniiRecords) * 100 : 0;
    
    console.log('A. Baumannii carbapenem resistance calculation results:', {
      totalAbaumanniiRecords: totalAbaumanniiRecords || 0,
      resistantCarbapenemCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Acinetobacter baumannii',
      antibiotic: 'Carbapenems',
      formula: 'A_BAUMANNII_CARBAPENEMS',
      totalTested: totalAbaumanniiRecords || 0,
      resistantCount: resistantCarbapenemCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='ac-' AND (MEM_ND10='R' OR ETP_ND10='R'))`,
        denominator: `COUNT(ORGANISM='ac-')`,
        description: 'Percentage of A. baumannii isolates resistant to carbapenems',
        antibiotics_tested: ['MEM_ND10 (Meropenem)', 'ETP_ND10 (Ertapenem)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning A. Baumannii carbapenem resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating A. Baumannii carbapenem resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate A. Baumannii carbapenem resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// E. Coli Carbapenems resistance calculation endpoint  
app.get("/make-server-2267887d/amr-ecoli-carbapenems-resistance", async (c) => {
  try {
    console.log('E. Coli Carbapenems resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get E. coli isolates (ORGANISM = 'eco')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, MEM_ND10, ETP_ND10', { count: 'exact' })
      .eq('ORGANISM', 'eco'); // Organism filter for E. coli
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: ecoliRecords, count: totalEcoliRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for E. coli carbapenem resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total E. coli isolates (ORGANISM='eco'):`, totalEcoliRecords);
    console.log('Sample E. coli records:', ecoliRecords?.slice(0, 3));
    
    // Calculate carbapenem resistance (CRE - Carbapenem-Resistant Enterobacteria)
    // Count isolates where any of MEM_ND10, ETP_ND10 equals 'R' (case-insensitive)
    let resistantCarbapenemCount = 0;
    
    if (ecoliRecords && ecoliRecords.length > 0) {
      ecoliRecords.forEach(record => {
        const mem = record.MEM_ND10;
        const etp = record.ETP_ND10;
        
        // Check if any of the carbapenem antibiotics show resistance (case-insensitive 'R')
        // Ignore blanks/NULL values
        const isResistant = [mem, etp].some(value => 
          value && typeof value === 'string' && value.toUpperCase() === 'R'
        );
        
        if (isResistant) {
          resistantCarbapenemCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalEcoliRecords > 0 ? 
      (resistantCarbapenemCount / totalEcoliRecords) * 100 : 0;
    
    console.log('E. Coli carbapenem resistance calculation results:', {
      totalEcoliRecords: totalEcoliRecords || 0,
      resistantCarbapenemCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Escherichia coli',
      antibiotic: 'Carbapenems',
      formula: 'E_COLI_CARBAPENEMS',
      totalTested: totalEcoliRecords || 0,
      resistantCount: resistantCarbapenemCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='eco' AND (MEM_ND10='R' OR ETP_ND10='R'))`,
        denominator: `COUNT(ORGANISM='eco')`,
        description: 'Percentage of E. coli isolates resistant to carbapenems (CRE)',
        antibiotics_tested: ['MEM_ND10 (Meropenem)', 'ETP_ND10 (Ertapenem)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning E. Coli carbapenem resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating E. Coli carbapenem resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate E. Coli carbapenem resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// K. Pneumoniae 3G Cephalosporins resistance calculation endpoint  
app.get("/make-server-2267887d/amr-kpneumoniae-3gc-resistance", async (c) => {
  try {
    console.log('K. Pneumoniae 3G Cephalosporins resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get K. pneumoniae isolates (ORGANISM = 'kpn')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, CAZ_ND30, CRO_ND30, CTX_ND30', { count: 'exact' })
      .eq('ORGANISM', 'kpn'); // Organism filter for K. pneumoniae
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: kpneumoniaeRecords, count: totalKpneumoniaeRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for K. pneumoniae 3GC resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total K. pneumoniae isolates (ORGANISM='kpn'):`, totalKpneumoniaeRecords);
    console.log('Sample K. pneumoniae records:', kpneumoniaeRecords?.slice(0, 3));
    
    // Calculate 3GC resistance
    // Count isolates where any of CAZ_ND30, CRO_ND30, CTX_ND30 equals 'R' (case-insensitive)
    let resistant3GCCount = 0;
    
    if (kpneumoniaeRecords && kpneumoniaeRecords.length > 0) {
      kpneumoniaeRecords.forEach(record => {
        const caz = record.CAZ_ND30;
        const cro = record.CRO_ND30; 
        const ctx = record.CTX_ND30;
        
        // Check if any of the 3GC antibiotics show resistance (case-insensitive 'R')
        // Ignore blanks/NULL values
        const isResistant = [caz, cro, ctx].some(value => 
          value && typeof value === 'string' && value.toUpperCase() === 'R'
        );
        
        if (isResistant) {
          resistant3GCCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalKpneumoniaeRecords > 0 ? 
      (resistant3GCCount / totalKpneumoniaeRecords) * 100 : 0;
    
    console.log('K. Pneumoniae 3GC resistance calculation results:', {
      totalKpneumoniaeRecords: totalKpneumoniaeRecords || 0,
      resistant3GCCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Klebsiella pneumoniae',
      antibiotic: '3G Cephalosporins',
      formula: 'K_PNEUMONIAE_3G_CEPHALOSPORINS',
      totalTested: totalKpneumoniaeRecords || 0,
      resistantCount: resistant3GCCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='kpn' AND (CAZ_ND30='R' OR CRO_ND30='R' OR CTX_ND30='R'))`,
        denominator: `COUNT(ORGANISM='kpn')`,
        description: 'Percentage of K. pneumoniae isolates resistant to 3rd generation cephalosporins',
        antibiotics_tested: ['CAZ_ND30 (Ceftazidime)', 'CRO_ND30 (Ceftriaxone)', 'CTX_ND30 (Cefotaxime)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning K. Pneumoniae 3GC resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating K. Pneumoniae 3GC resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate K. Pneumoniae 3GC resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// K. Pneumoniae Aminoglycosides resistance calculation endpoint  
app.get("/make-server-2267887d/amr-kpneumoniae-aminoglycosides-resistance", async (c) => {
  try {
    console.log('K. Pneumoniae Aminoglycosides resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get K. pneumoniae isolates (ORGANISM = 'kpn')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, GEN_ND10, AMK_ND30', { count: 'exact' })
      .eq('ORGANISM', 'kpn'); // Organism filter for K. pneumoniae
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: kpneumoniaeRecords, count: totalKpneumoniaeRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for K. pneumoniae aminoglycoside resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total K. pneumoniae isolates (ORGANISM='kpn'):`, totalKpneumoniaeRecords);
    console.log('Sample K. pneumoniae records:', kpneumoniaeRecords?.slice(0, 3));
    
    // Calculate aminoglycoside resistance
    // Count isolates where any of GEN_ND10, AMK_ND30 equals 'R' (case-insensitive)
    let resistantAminoglycosideCount = 0;
    
    if (kpneumoniaeRecords && kpneumoniaeRecords.length > 0) {
      kpneumoniaeRecords.forEach(record => {
        const gen = record.GEN_ND10;
        const amk = record.AMK_ND30;
        
        // Check if any of the aminoglycoside antibiotics show resistance (case-insensitive 'R')
        // Ignore blanks/NULL values
        const isResistant = [gen, amk].some(value => 
          value && typeof value === 'string' && value.toUpperCase() === 'R'
        );
        
        if (isResistant) {
          resistantAminoglycosideCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalKpneumoniaeRecords > 0 ? 
      (resistantAminoglycosideCount / totalKpneumoniaeRecords) * 100 : 0;
    
    console.log('K. Pneumoniae aminoglycoside resistance calculation results:', {
      totalKpneumoniaeRecords: totalKpneumoniaeRecords || 0,
      resistantAminoglycosideCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Aminoglycosides',
      formula: 'K_PNEUMONIAE_AMINOGLYCOSIDES',
      totalTested: totalKpneumoniaeRecords || 0,
      resistantCount: resistantAminoglycosideCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='kpn' AND (GEN_ND10='R' OR AMK_ND30='R'))`,
        denominator: `COUNT(ORGANISM='kpn')`,
        description: 'Percentage of K. pneumoniae isolates resistant to aminoglycosides',
        antibiotics_tested: ['GEN_ND10 (Gentamicin)', 'AMK_ND30 (Amikacin)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning K. Pneumoniae aminoglycoside resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating K. Pneumoniae aminoglycoside resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate K. Pneumoniae aminoglycoside resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// K. Pneumoniae Carbapenems resistance calculation endpoint  
app.get("/make-server-2267887d/amr-kpneumoniae-carbapenems-resistance", async (c) => {
  try {
    console.log('K. Pneumoniae Carbapenems resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get K. pneumoniae isolates (ORGANISM = 'kpn')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, MEM_ND10, ETP_ND10', { count: 'exact' })
      .eq('ORGANISM', 'kpn'); // Organism filter for K. pneumoniae
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: kpneumoniaeRecords, count: totalKpneumoniaeRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for K. pneumoniae carbapenem resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total K. pneumoniae isolates (ORGANISM='kpn'):`, totalKpneumoniaeRecords);
    console.log('Sample K. pneumoniae records:', kpneumoniaeRecords?.slice(0, 3));
    
    // Calculate carbapenem resistance (CRE - Carbapenem-Resistant Enterobacteria)
    // Count isolates where any of MEM_ND10, ETP_ND10 equals 'R' (case-insensitive)
    let resistantCarbapenemCount = 0;
    
    if (kpneumoniaeRecords && kpneumoniaeRecords.length > 0) {
      kpneumoniaeRecords.forEach(record => {
        const mem = record.MEM_ND10;
        const etp = record.ETP_ND10;
        
        // Check if any of the carbapenem antibiotics show resistance (case-insensitive 'R')
        // Ignore blanks/NULL values
        const isResistant = [mem, etp].some(value => 
          value && typeof value === 'string' && value.toUpperCase() === 'R'
        );
        
        if (isResistant) {
          resistantCarbapenemCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalKpneumoniaeRecords > 0 ? 
      (resistantCarbapenemCount / totalKpneumoniaeRecords) * 100 : 0;
    
    console.log('K. Pneumoniae carbapenem resistance calculation results:', {
      totalKpneumoniaeRecords: totalKpneumoniaeRecords || 0,
      resistantCarbapenemCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Carbapenems',
      formula: 'K_PNEUMONIAE_CARBAPENEMS',
      totalTested: totalKpneumoniaeRecords || 0,
      resistantCount: resistantCarbapenemCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='kpn' AND (MEM_ND10='R' OR ETP_ND10='R'))`,
        denominator: `COUNT(ORGANISM='kpn')`,
        description: 'Percentage of K. pneumoniae isolates resistant to carbapenems (CRE)',
        antibiotics_tested: ['MEM_ND10 (Meropenem)', 'ETP_ND10 (Ertapenem)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning K. Pneumoniae carbapenem resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating K. Pneumoniae carbapenem resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate K. Pneumoniae carbapenem resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// K. Pneumoniae Fluoroquinolones resistance calculation endpoint  
app.get("/make-server-2267887d/amr-kpneumoniae-fluoroquinolones-resistance", async (c) => {
  try {
    console.log('K. Pneumoniae Fluoroquinolones resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get K. pneumoniae isolates (ORGANISM = 'kpn')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, CIP_ND5, LVX_ND5', { count: 'exact' })
      .eq('ORGANISM', 'kpn'); // Organism filter for K. pneumoniae
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: kpneumoniaeRecords, count: totalKpneumoniaeRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for K. pneumoniae fluoroquinolone resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total K. pneumoniae isolates (ORGANISM='kpn'):`, totalKpneumoniaeRecords);
    console.log('Sample K. pneumoniae records:', kpneumoniaeRecords?.slice(0, 3));
    
    // Calculate fluoroquinolone resistance
    // Count isolates where any of CIP_ND5, LVX_ND5 equals 'R' (case-insensitive)
    let resistantFluoroquinoloneCount = 0;
    
    if (kpneumoniaeRecords && kpneumoniaeRecords.length > 0) {
      kpneumoniaeRecords.forEach(record => {
        const cip = record.CIP_ND5;
        const lvx = record.LVX_ND5;
        
        // Check if any of the fluoroquinolone antibiotics show resistance (case-insensitive 'R')
        // Ignore blanks/NULL values
        const isResistant = [cip, lvx].some(value => 
          value && typeof value === 'string' && value.toUpperCase() === 'R'
        );
        
        if (isResistant) {
          resistantFluoroquinoloneCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalKpneumoniaeRecords > 0 ? 
      (resistantFluoroquinoloneCount / totalKpneumoniaeRecords) * 100 : 0;
    
    console.log('K. Pneumoniae fluoroquinolone resistance calculation results:', {
      totalKpneumoniaeRecords: totalKpneumoniaeRecords || 0,
      resistantFluoroquinoloneCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Fluoroquinolones',
      formula: 'K_PNEUMONIAE_FLUOROQUINOLONES',
      totalTested: totalKpneumoniaeRecords || 0,
      resistantCount: resistantFluoroquinoloneCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='kpn' AND (CIP_ND5='R' OR LVX_ND5='R'))`,
        denominator: `COUNT(ORGANISM='kpn')`,
        description: 'Percentage of K. pneumoniae isolates resistant to fluoroquinolones',
        antibiotics_tested: ['CIP_ND5 (Ciprofloxacin)', 'LVX_ND5 (Levofloxacin)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning K. Pneumoniae fluoroquinolone resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating K. Pneumoniae fluoroquinolone resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate K. Pneumoniae fluoroquinolone resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// P. Aeruginosa Carbapenems resistance calculation endpoint  
app.get("/make-server-2267887d/amr-paeruginosa-carbapenems-resistance", async (c) => {
  try {
    console.log('P. Aeruginosa Carbapenems resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get P. aeruginosa isolates (ORGANISM = 'pae')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, MEM_ND10, ETP_ND10', { count: 'exact' })
      .eq('ORGANISM', 'pae'); // Organism filter for P. aeruginosa
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: paeruginosaRecords, count: totalPaeruginosaRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for P. aeruginosa carbapenem resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total P. aeruginosa isolates (ORGANISM='pae'):`, totalPaeruginosaRecords);
    console.log('Sample P. aeruginosa records:', paeruginosaRecords?.slice(0, 3));
    
    // Calculate carbapenem resistance
    // Count isolates where any of MEM_ND10, ETP_ND10 equals 'R' (case-insensitive)
    let resistantCarbapenemCount = 0;
    
    if (paeruginosaRecords && paeruginosaRecords.length > 0) {
      paeruginosaRecords.forEach(record => {
        const mem = record.MEM_ND10;
        const etp = record.ETP_ND10;
        
        // Check if any of the carbapenem antibiotics show resistance (case-insensitive 'R')
        // Ignore blanks/NULL values
        const isResistant = [mem, etp].some(value => 
          value && typeof value === 'string' && value.toUpperCase() === 'R'
        );
        
        if (isResistant) {
          resistantCarbapenemCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalPaeruginosaRecords > 0 ? 
      (resistantCarbapenemCount / totalPaeruginosaRecords) * 100 : 0;
    
    console.log('P. Aeruginosa carbapenem resistance calculation results:', {
      totalPaeruginosaRecords: totalPaeruginosaRecords || 0,
      resistantCarbapenemCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Pseudomonas aeruginosa',
      antibiotic: 'Carbapenems',
      formula: 'P_AERUGINOSA_CARBAPENEMS',
      totalTested: totalPaeruginosaRecords || 0,
      resistantCount: resistantCarbapenemCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='pae' AND (MEM_ND10='R' OR ETP_ND10='R'))`,
        denominator: `COUNT(ORGANISM='pae')`,
        description: 'Percentage of P. aeruginosa isolates resistant to carbapenems',
        antibiotics_tested: ['MEM_ND10 (Meropenem)', 'ETP_ND10 (Ertapenem)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning P. Aeruginosa carbapenem resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating P. Aeruginosa carbapenem resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate P. Aeruginosa carbapenem resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// S. Pneumoniae 3G Cephalosporins resistance calculation endpoint  
app.get("/make-server-2267887d/amr-spneumoniae-3gc-resistance", async (c) => {
  try {
    console.log('S. Pneumoniae 3G Cephalosporins resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get S. pneumoniae isolates (ORGANISM = 'spn')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, CAZ_ND30, CRO_ND30, CTX_ND30', { count: 'exact' })
      .eq('ORGANISM', 'spn'); // Organism filter for S. pneumoniae
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: spneumoniaeRecords, count: totalSpneumoniaeRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for S. pneumoniae 3GC resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total S. pneumoniae isolates (ORGANISM='spn'):`, totalSpneumoniaeRecords);
    console.log('Sample S. pneumoniae records:', spneumoniaeRecords?.slice(0, 3));
    
    // Calculate 3GC resistance
    // Count isolates where any of CAZ_ND30, CRO_ND30, CTX_ND30 equals 'R' (case-insensitive)
    let resistant3GCCount = 0;
    
    if (spneumoniaeRecords && spneumoniaeRecords.length > 0) {
      spneumoniaeRecords.forEach(record => {
        const caz = record.CAZ_ND30;
        const cro = record.CRO_ND30; 
        const ctx = record.CTX_ND30;
        
        // Check if any of the 3GC antibiotics show resistance (case-insensitive 'R')
        // Ignore blanks/NULL values
        const isResistant = [caz, cro, ctx].some(value => 
          value && typeof value === 'string' && value.toUpperCase() === 'R'
        );
        
        if (isResistant) {
          resistant3GCCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalSpneumoniaeRecords > 0 ? 
      (resistant3GCCount / totalSpneumoniaeRecords) * 100 : 0;
    
    console.log('S. Pneumoniae 3GC resistance calculation results:', {
      totalSpneumoniaeRecords: totalSpneumoniaeRecords || 0,
      resistant3GCCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Streptococcus pneumoniae',
      antibiotic: '3G Cephalosporins',
      formula: 'S_PNEUMONIAE_3G_CEPHALOSPORINS',
      totalTested: totalSpneumoniaeRecords || 0,
      resistantCount: resistant3GCCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='spn' AND (CAZ_ND30='R' OR CRO_ND30='R' OR CTX_ND30='R'))`,
        denominator: `COUNT(ORGANISM='spn')`,
        description: 'Percentage of S. pneumoniae isolates resistant to 3rd generation cephalosporins',
        antibiotics_tested: ['CAZ_ND30 (Ceftazidime)', 'CRO_ND30 (Ceftriaxone)', 'CTX_ND30 (Cefotaxime)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning S. Pneumoniae 3GC resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating S. Pneumoniae 3GC resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate S. Pneumoniae 3GC resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// S. Pneumoniae Penicillin resistance calculation endpoint  
app.get("/make-server-2267887d/amr-spneumoniae-penicillin-resistance", async (c) => {
  try {
    console.log('S. Pneumoniae Penicillin resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get S. pneumoniae isolates (ORGANISM = 'spn')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, OXA_ND1, PNV_ND10', { count: 'exact' })
      .eq('ORGANISM', 'spn'); // Organism filter for S. pneumoniae
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: spneumoniaeRecords, count: totalSpneumoniaeRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for S. pneumoniae penicillin resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total S. pneumoniae isolates (ORGANISM='spn'):`, totalSpneumoniaeRecords);
    console.log('Sample S. pneumoniae records:', spneumoniaeRecords?.slice(0, 3));
    
    // Calculate penicillin resistance
    // Count isolates where BOTH OXA_ND1='R' AND PNV_ND10='R' (case-insensitive)
    // This follows the oxacillin screen + penicillin result logic
    let resistantPenicillinCount = 0;
    
    if (spneumoniaeRecords && spneumoniaeRecords.length > 0) {
      spneumoniaeRecords.forEach(record => {
        const oxa = record.OXA_ND1;
        const pnv = record.PNV_ND10;
        
        // Check if BOTH oxacillin and penicillin show resistance (case-insensitive 'R')
        // Both must be 'R' for penicillin resistance
        const oxaResistant = oxa && typeof oxa === 'string' && oxa.toUpperCase() === 'R';
        const pnvResistant = pnv && typeof pnv === 'string' && pnv.toUpperCase() === 'R';
        
        if (oxaResistant && pnvResistant) {
          resistantPenicillinCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistanceRate = totalSpneumoniaeRecords > 0 ? 
      (resistantPenicillinCount / totalSpneumoniaeRecords) * 100 : 0;
    
    console.log('S. Pneumoniae penicillin resistance calculation results:', {
      totalSpneumoniaeRecords: totalSpneumoniaeRecords || 0,
      resistantPenicillinCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Streptococcus pneumoniae',
      antibiotic: 'Penicillin',
      formula: 'S_PNEUMONIAE_PENICILLIN',
      totalTested: totalSpneumoniaeRecords || 0,
      resistantCount: resistantPenicillinCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='spn' AND OXA_ND1='R' AND PNV_ND10='R')`,
        denominator: `COUNT(ORGANISM='spn')`,
        description: 'Percentage of S. pneumoniae isolates resistant to penicillin (oxacillin screen + penicillin V)',
        antibiotics_tested: ['OXA_ND1 (Oxacillin screen)', 'PNV_ND10 (Penicillin V)'],
        note: 'Resistance requires BOTH oxacillin screen AND penicillin V to be resistant'
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning S. Pneumoniae penicillin resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating S. Pneumoniae penicillin resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate S. Pneumoniae penicillin resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// E. Coli 3G Cephalosporins resistance calculation endpoint  
app.get("/make-server-2267887d/amr-ecoli-3gc-resistance", async (c) => {
  try {
    console.log('E. Coli 3G Cephalosporins resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get E. coli isolates
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, CAZ_ND30, CRO_ND30, CTX_ND30', { count: 'exact' })
      .eq('ORGANISM', 'eco'); // Organism filter for E. coli
    
    // Apply dynamic filters if any (excluding organism which is already filtered)
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: ecoliRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for E. coli 3GC resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total E. coli isolates from query:`, ecoliRecords?.length || 0);
    console.log('Sample E. coli records:', ecoliRecords?.slice(0, 3));
    
    // Filter to only include records with valid antibiotic susceptibility data (matching MonitorSUM logic)
    const validEcoData = ecoliRecords?.filter(record => 
      (record.CTX_ND30 && ['S', 'I', 'R'].includes(String(record.CTX_ND30).toUpperCase())) ||
      (record.CRO_ND30 && ['S', 'I', 'R'].includes(String(record.CRO_ND30).toUpperCase())) ||
      (record.CAZ_ND30 && ['S', 'I', 'R'].includes(String(record.CAZ_ND30).toUpperCase()))
    ) || [];
    
    const totalEcoliRecords = validEcoData.length;
    
    // Calculate 3GC resistance (matching MonitorSUM logic)
    // Count isolates where any of CAZ_ND30, CRO_ND30, CTX_ND30 equals 'R' (case-insensitive)
    const resistant3GCCount = validEcoData.filter(record => 
      String(record.CTX_ND30 || '').toUpperCase() === 'R' ||
      String(record.CRO_ND30 || '').toUpperCase() === 'R' ||
      String(record.CAZ_ND30 || '').toUpperCase() === 'R'
    ).length;
    
    // Calculate resistance percentage
    const resistanceRate = totalEcoliRecords > 0 ? 
      (resistant3GCCount / totalEcoliRecords) * 100 : 0;
    
    console.log('E. Coli 3GC resistance calculation results:', {
      totalEcoliRecords: totalEcoliRecords || 0,
      resistant3GCCount,
      resistanceRate: resistanceRate.toFixed(1)
    });
    
    const resistanceData = {
      organism: 'Escherichia coli',
      antibiotic: '3G Cephalosporins',
      formula: 'E_COLI_3G_CEPHALOSPORINS',
      totalTested: totalEcoliRecords || 0,
      resistantCount: resistant3GCCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='eco' AND (CAZ_ND30='R' OR CRO_ND30='R' OR CTX_ND30='R'))`,
        denominator: `COUNT(ORGANISM='eco')`,
        description: 'Percentage of E. coli isolates resistant to 3rd generation cephalosporins',
        antibiotics_tested: ['CAZ_ND30 (Ceftazidime)', 'CRO_ND30 (Ceftriaxone)', 'CTX_ND30 (Cefotaxime)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning E. Coli 3GC resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating E. Coli 3GC resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate E. Coli 3GC resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});



// S. aureus Methicillin resistance calculation endpoint  
app.get("/make-server-2267887d/amr-saureus-methicillin-resistance", async (c) => {
  try {
    console.log('S. aureus Methicillin resistance calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Use FOX_ND30 (cefoxitin) for S. aureus methicillin resistance detection
    const methicillinColumn = 'FOX_ND30';
    
    // Build query to get S. aureus isolates  
    let query = supabase
      .from('AMR_HH')
      .select(`ORGANISM, ${methicillinColumn}`, { count: 'exact' })
      .eq('ORGANISM', 'sau'); // Filter for S. aureus organism codes (exact match)
    
    // Apply dynamic filters if any
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: saureusRecords, count: totalSaureusRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for S. aureus methicillin resistance:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total S. aureus isolates (ORGANISM ILIKE 'sau%'):`, totalSaureusRecords);
    console.log('Sample S. aureus records:', saureusRecords?.slice(0, 3));
    
    // Calculate Methicillin resistance using FOX_ND30='R'
    // Count isolates where FOX_ND30 column equals 'R' (case-insensitive)
    let resistantFoxCount = 0;
    let validTestedCount = 0; // Count only records with valid FOX_ND30 values
    
    if (saureusRecords && saureusRecords.length > 0) {
      saureusRecords.forEach(record => {
        const foxResult = record[methicillinColumn];
        
        // Only count records with valid FOX_ND30 results (S, I, R)
        if (foxResult && typeof foxResult === 'string' && ['S', 'I', 'R'].includes(foxResult.toUpperCase())) {
          validTestedCount++;
          
          // Check if FOX result shows resistance (case-insensitive 'R')
          const isResistant = foxResult.toUpperCase() === 'R';
          
          if (isResistant) {
            resistantFoxCount++;
          }
        }
      });
    }
    
    // Calculate resistance percentage using only valid tested isolates
    const resistanceRate = validTestedCount > 0 ? 
      (resistantFoxCount / validTestedCount) * 100 : 0;
    
    console.log('S. aureus Methicillin resistance calculation results:', {
      totalSaureusRecords: totalSaureusRecords || 0,
      validTestedCount,
      resistantFoxCount,
      resistanceRate: resistanceRate.toFixed(1),
      methicillinColumnUsed: methicillinColumn
    });
    
    const resistanceData = {
      organism: 'Staphylococcus aureus',
      antibiotic: 'Methicillin',
      formula: 'S_AUREUS_METHICILLIN',
      totalTested: validTestedCount,
      resistantCount: resistantFoxCount,
      resistanceRate: parseFloat(resistanceRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='sau' AND ${methicillinColumn}='R')`,
        denominator: `COUNT(ORGANISM='sau' AND ${methicillinColumn} IN ('S','I','R'))`,
        description: 'Percentage of S. aureus isolates resistant to methicillin (MRSA) using cefoxitin disc',
        formula: '100 * COUNT(sau AND FOX_ND30=\'R\') / COUNT(sau AND FOX_ND30 IS VALID)',
        antibiotics_tested: [`${methicillinColumn} (Cefoxitin disc for methicillin resistance)`],
        organism_codes: ['sau']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning S. aureus Methicillin resistance data:', resistanceData);
    return c.json(resistanceData);
    
  } catch (error) {
    console.error('Error calculating S. aureus Methicillin resistance from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate S. aureus Methicillin resistance: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// A. baumannii Carbapenems resistance by year endpoint for sparkline
app.get("/make-server-2267887d/amr-abaumannii-carbapenems-by-year", async (c) => {
  try {
    console.log('A. baumannii Carbapenems resistance by year endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // First, check what carbapenem columns are available
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let carbapenemColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      console.log('Available columns in AMR_HH:', availableColumns.slice(0, 10), '... (showing first 10)');
      
      // Look for carbapenem columns (Meropenem, Imipenem, Ertapenem, etc.)
      const potentialCarbapenemColumns = ['MEM_ND10', 'IPM_ND10', 'ETP_ND10', 'MEM', 'IPM', 'ETP', 'MEROPENEM', 'IMIPENEM', 'ERTAPENEM'];
      carbapenemColumns = potentialCarbapenemColumns.filter(col => availableColumns.includes(col));
      console.log('Detected carbapenem columns:', carbapenemColumns);
    }
    
    if (carbapenemColumns.length === 0) {
      throw new Error('No carbapenem resistance columns found in AMR_HH table');
    }
    
    // Build query to get A. baumannii isolates with YEAR_SPEC
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...carbapenemColumns];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'ac%'); // A. baumannii organism codes start with 'ac'
    
    // Apply dynamic filters if any
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 
      'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: baumanniiRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for A. baumannii carbapenems by year:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total A. baumannii isolates found:`, baumanniiRecords?.length || 0);
    console.log('Sample A. baumannii records:', baumanniiRecords?.slice(0, 3));
    
    // Group by YEAR_SPEC and calculate resistance percentage for each year
    const yearData = {};
    
    if (baumanniiRecords && baumanniiRecords.length > 0) {
      baumanniiRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return; // Skip records without year
        
        if (!yearData[year]) {
          yearData[year] = {
            total: 0,
            resistant: 0
          };
        }
        
        yearData[year].total++;
        
        // Check if any carbapenem shows resistance (case-insensitive 'R')
        const isResistant = carbapenemColumns.some(col => {
          const result = record[col];
          return result && typeof result === 'string' && result.toUpperCase() === 'R';
        });
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    // Convert to array and calculate resistance percentages
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0, // Round to 1 decimal
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year); // Sort by year ascending
    
    console.log('A. baumannii Carbapenems resistance by year results:', {
      totalYears: yearResistanceArray.length,
      yearRange: yearResistanceArray.length > 0 ? 
        `${yearResistanceArray[0].year}-${yearResistanceArray[yearResistanceArray.length - 1].year}` : 'No data',
      carbapenemColumnsUsed: carbapenemColumns,
      yearData: yearResistanceArray
    });
    
    const responseData = {
      organism: 'Acinetobacter baumannii',
      antibiotic: 'Carbapenems',
      formula: 'A_BAUMANNII_CARBAPENEMS',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      yearRange: yearResistanceArray.length > 0 ? 
        `${yearResistanceArray[0].year}-${yearResistanceArray[yearResistanceArray.length - 1].year}` : 'No data',
      calculation: {
        description: 'Percentage of A. baumannii isolates resistant to carbapenems by year',
        carbapenem_columns_tested: carbapenemColumns,
        organism_filter: 'ORGANISM ILIKE \'ac%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning A. baumannii Carbapenems by year data:', responseData);
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating A. baumannii Carbapenems resistance by year from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate A. baumannii Carbapenems resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// E. coli Carbapenems resistance by year endpoint
app.get("/make-server-2267887d/amr-ecoli-carbapenems-by-year", async (c) => {
  try {
    console.log('E. coli Carbapenems resistance by year endpoint called');
    const filters = c.req.query();
    
    // Check AMR_HH table availability
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available carbapenem columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let carbapenemColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potentialCarbapenemColumns = ['MEM_ND10', 'IPM_ND10', 'ETP_ND10', 'MEM', 'IPM', 'ETP', 'MEROPENEM', 'IMIPENEM', 'ERTAPENEM'];
      carbapenemColumns = potentialCarbapenemColumns.filter(col => availableColumns.includes(col));
    }
    
    if (carbapenemColumns.length === 0) {
      throw new Error('No carbapenem resistance columns found in AMR_HH table');
    }
    
    // Build query for E. coli isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...carbapenemColumns];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'eco%'); // E. coli organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: ecoliRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (ecoliRecords && ecoliRecords.length > 0) {
      ecoliRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const isResistant = carbapenemColumns.some(col => {
          const result = record[col];
          return result && typeof result === 'string' && result.toUpperCase() === 'R';
        });
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Escherichia coli',
      antibiotic: 'Carbapenems',
      formula: 'E_COLI_CARBAPENEMS',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of E. coli isolates resistant to carbapenems by year',
        carbapenem_columns_tested: carbapenemColumns,
        organism_filter: 'ORGANISM ILIKE \'eco%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating E. coli Carbapenems resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate E. coli Carbapenems resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Enterococci Vancomycin resistance by year endpoint
app.get("/make-server-2267887d/amr-enterococci-vancomycin-by-year", async (c) => {
  try {
    console.log('Enterococci Vancomycin resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available vancomycin columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let vanColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potentialVanColumns = ['VAN_ND30', 'VAN', 'VANCOMYCIN'];
      vanColumns = potentialVanColumns.filter(col => availableColumns.includes(col));
    }
    
    if (vanColumns.length === 0) {
      throw new Error('No vancomycin resistance columns found in AMR_HH table');
    }
    
    const vanColumn = vanColumns[0]; // Use first available column
    
    // Build query for Enterococci isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', vanColumn];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .in('ORGANISM', ['ent', 'efa', 'efm']); // Enterococci organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: enterococciRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (enterococciRecords && enterococciRecords.length > 0) {
      enterococciRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const vanResult = record[vanColumn];
        const isResistant = vanResult && typeof vanResult === 'string' && vanResult.toUpperCase() === 'R';
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Enterococci',
      antibiotic: 'Vancomycin',
      formula: 'ENTEROCOCCI_VANCOMYCIN',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of Enterococci isolates resistant to vancomycin by year',
        vancomycin_column_tested: vanColumn,
        organism_filter: 'ORGANISM IN (\'ent\', \'efa\', \'efm\')'
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating Enterococci Vancomycin resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate Enterococci Vancomycin resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// K. pneumoniae Carbapenems resistance by year endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-carbapenems-by-year", async (c) => {
  try {
    console.log('K. pneumoniae Carbapenems resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available carbapenem columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let carbapenemColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potentialCarbapenemColumns = ['MEM_ND10', 'IPM_ND10', 'ETP_ND10', 'MEM', 'IPM', 'ETP', 'MEROPENEM', 'IMIPENEM', 'ERTAPENEM'];
      carbapenemColumns = potentialCarbapenemColumns.filter(col => availableColumns.includes(col));
    }
    
    if (carbapenemColumns.length === 0) {
      throw new Error('No carbapenem resistance columns found in AMR_HH table');
    }
    
    // Build query for K. pneumoniae isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...carbapenemColumns];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'kp%'); // K. pneumoniae organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: kpneumoniaeRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (kpneumoniaeRecords && kpneumoniaeRecords.length > 0) {
      kpneumoniaeRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const isResistant = carbapenemColumns.some(col => {
          const result = record[col];
          return result && typeof result === 'string' && result.toUpperCase() === 'R';
        });
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Carbapenems',
      formula: 'K_PNEUMONIAE_CARBAPENEMS',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of K. pneumoniae isolates resistant to carbapenems by year',
        carbapenem_columns_tested: carbapenemColumns,
        organism_filter: 'ORGANISM ILIKE \'kp%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating K. pneumoniae Carbapenems resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate K. pneumoniae Carbapenems resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// P. aeruginosa Carbapenems resistance by year endpoint
app.get("/make-server-2267887d/amr-paeruginosa-carbapenems-by-year", async (c) => {
  try {
    console.log('P. aeruginosa Carbapenems resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available carbapenem columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let carbapenemColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potentialCarbapenemColumns = ['MEM_ND10', 'IPM_ND10', 'ETP_ND10', 'MEM', 'IPM', 'ETP', 'MEROPENEM', 'IMIPENEM', 'ERTAPENEM'];
      carbapenemColumns = potentialCarbapenemColumns.filter(col => availableColumns.includes(col));
    }
    
    if (carbapenemColumns.length === 0) {
      throw new Error('No carbapenem resistance columns found in AMR_HH table');
    }
    
    // Build query for P. aeruginosa isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...carbapenemColumns];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'pae%'); // P. aeruginosa organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: paeruginosaRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (paeruginosaRecords && paeruginosaRecords.length > 0) {
      paeruginosaRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const isResistant = carbapenemColumns.some(col => {
          const result = record[col];
          return result && typeof result === 'string' && result.toUpperCase() === 'R';
        });
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Pseudomonas aeruginosa',
      antibiotic: 'Carbapenems',
      formula: 'P_AERUGINOSA_CARBAPENEMS',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of P. aeruginosa isolates resistant to carbapenems by year',
        carbapenem_columns_tested: carbapenemColumns,
        organism_filter: 'ORGANISM ILIKE \'pae%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating P. aeruginosa Carbapenems resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate P. aeruginosa Carbapenems resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// S. aureus Methicillin resistance by year endpoint  
app.get("/make-server-2267887d/amr-saureus-methicillin-by-year", async (c) => {
  try {
    console.log('S. aureus Methicillin resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Use FOX_ND30 (cefoxitin) for S. aureus methicillin resistance detection
    const methicillinColumn = 'FOX_ND30';
    
    // Build query for S. aureus isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', methicillinColumn];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'sau%'); // S. aureus organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: saureusRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (saureusRecords && saureusRecords.length > 0) {
      saureusRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const methResult = record[methicillinColumn];
        const isResistant = methResult && typeof methResult === 'string' && methResult.toUpperCase() === 'R';
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Staphylococcus aureus',
      antibiotic: 'Methicillin',
      formula: 'S_AUREUS_METHICILLIN',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of S. aureus isolates resistant to methicillin (MRSA) by year using cefoxitin disc (FOX_ND30)',
        methicillin_column_tested: methicillinColumn,
        organism_filter: 'ORGANISM ILIKE \'sau%\'',
        formula: '100 * COUNT(sau AND FOX_ND30=\'R\') / COUNT(sau)'
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating S. aureus Methicillin resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate S. aureus Methicillin resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// K. pneumoniae 3G Cephalosporins resistance by year endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-3gcephalosporins-by-year", async (c) => {
  try {
    console.log('K. pneumoniae 3G Cephalosporins resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available 3G cephalosporin columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let cephalosporinColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potential3GCephalosporinColumns = ['CTX_ND30', 'CTX', 'CRO_ND30', 'CRO', 'CEFTRIAXONE', 'CEFOTAXIME', 'CAZ_ND30', 'CAZ', 'CEFTAZIDIME'];
      cephalosporinColumns = potential3GCephalosporinColumns.filter(col => availableColumns.includes(col));
    }
    
    if (cephalosporinColumns.length === 0) {
      throw new Error('No 3G cephalosporin resistance columns found in AMR_HH table');
    }
    
    // Build query for K. pneumoniae isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...cephalosporinColumns];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'kp%'); // K. pneumoniae organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: kpneumoniaeRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (kpneumoniaeRecords && kpneumoniaeRecords.length > 0) {
      kpneumoniaeRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const isResistant = cephalosporinColumns.some(col => {
          const result = record[col];
          return result && typeof result === 'string' && result.toUpperCase() === 'R';
        });
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Klebsiella pneumoniae',
      antibiotic: '3G Cephalosporins',
      formula: 'K_PNEUMONIAE_3G_CEPHALOSPORINS',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of K. pneumoniae isolates resistant to 3G cephalosporins by year',
        cephalosporin_columns_tested: cephalosporinColumns,
        organism_filter: 'ORGANISM ILIKE \'kp%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating K. pneumoniae 3G Cephalosporins resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate K. pneumoniae 3G Cephalosporins resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// K. pneumoniae Fluoroquinolones resistance by year endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-fluoroquinolones-by-year", async (c) => {
  try {
    console.log('K. pneumoniae Fluoroquinolones resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available fluoroquinolone columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let fluoroquinoloneColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potentialFluoroquinoloneColumns = ['CIP_ND5', 'CIP', 'CIPROFLOXACIN', 'LEV_ND5', 'LEV', 'LEVOFLOXACIN', 'OFX_ND5', 'OFX', 'OFLOXACIN'];
      fluoroquinoloneColumns = potentialFluoroquinoloneColumns.filter(col => availableColumns.includes(col));
    }
    
    if (fluoroquinoloneColumns.length === 0) {
      throw new Error('No fluoroquinolone resistance columns found in AMR_HH table');
    }
    
    // Build query for K. pneumoniae isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...fluoroquinoloneColumns];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'kp%'); // K. pneumoniae organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: kpneumoniaeRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (kpneumoniaeRecords && kpneumoniaeRecords.length > 0) {
      kpneumoniaeRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const isResistant = fluoroquinoloneColumns.some(col => {
          const result = record[col];
          return result && typeof result === 'string' && result.toUpperCase() === 'R';
        });
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Fluoroquinolones',
      formula: 'K_PNEUMONIAE_FLUOROQUINOLONES',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of K. pneumoniae isolates resistant to fluoroquinolones by year',
        fluoroquinolone_columns_tested: fluoroquinoloneColumns,
        organism_filter: 'ORGANISM ILIKE \'kp%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating K. pneumoniae Fluoroquinolones resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate K. pneumoniae Fluoroquinolones resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// S. pneumoniae 3G Cephalosporins resistance by year endpoint
app.get("/make-server-2267887d/amr-spneumoniae-3gcephalosporins-by-year", async (c) => {
  try {
    console.log('S. pneumoniae 3G Cephalosporins resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available 3G cephalosporin columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let cephalosporinColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potential3GCephalosporinColumns = ['CTX_ND30', 'CTX', 'CRO_ND30', 'CRO', 'CEFTRIAXONE', 'CEFOTAXIME', 'CAZ_ND30', 'CAZ', 'CEFTAZIDIME'];
      cephalosporinColumns = potential3GCephalosporinColumns.filter(col => availableColumns.includes(col));
    }
    
    if (cephalosporinColumns.length === 0) {
      throw new Error('No 3G cephalosporin resistance columns found in AMR_HH table');
    }
    
    // Build query for S. pneumoniae isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...cephalosporinColumns];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'spn%'); // S. pneumoniae organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: spneumoniaeRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (spneumoniaeRecords && spneumoniaeRecords.length > 0) {
      spneumoniaeRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const isResistant = cephalosporinColumns.some(col => {
          const result = record[col];
          return result && typeof result === 'string' && result.toUpperCase() === 'R';
        });
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Streptococcus pneumoniae',
      antibiotic: '3G Cephalosporins',
      formula: 'S_PNEUMONIAE_3G_CEPHALOSPORINS',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of S. pneumoniae isolates resistant to 3G cephalosporins by year',
        cephalosporin_columns_tested: cephalosporinColumns,
        organism_filter: 'ORGANISM ILIKE \'spn%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating S. pneumoniae 3G Cephalosporins resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate S. pneumoniae 3G Cephalosporins resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// S. pneumoniae Penicillin resistance by year endpoint
app.get("/make-server-2267887d/amr-spneumoniae-penicillin-by-year", async (c) => {
  try {
    console.log('S. pneumoniae Penicillin resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available penicillin columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let penicillinColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potentialPenicillinColumns = ['PEN_ND10', 'PEN', 'PENICILLIN', 'P_ND10', 'P'];
      penicillinColumns = potentialPenicillinColumns.filter(col => availableColumns.includes(col));
    }
    
    if (penicillinColumns.length === 0) {
      throw new Error('No penicillin resistance columns found in AMR_HH table');
    }
    
    const penicillinColumn = penicillinColumns[0]; // Use first available column
    
    // Build query for S. pneumoniae isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', penicillinColumn];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'spn%'); // S. pneumoniae organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: spneumoniaeRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (spneumoniaeRecords && spneumoniaeRecords.length > 0) {
      spneumoniaeRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const penResult = record[penicillinColumn];
        const isResistant = penResult && typeof penResult === 'string' && penResult.toUpperCase() === 'R';
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Streptococcus pneumoniae',
      antibiotic: 'Penicillin',
      formula: 'S_PNEUMONIAE_PENICILLIN',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of S. pneumoniae isolates resistant to penicillin by year',
        penicillin_column_tested: penicillinColumn,
        organism_filter: 'ORGANISM ILIKE \'spn%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating S. pneumoniae Penicillin resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate S. pneumoniae Penicillin resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// K. pneumoniae Aminoglycosides resistance by year endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-aminoglycosides-by-year", async (c) => {
  try {
    console.log('K. pneumoniae Aminoglycosides resistance by year endpoint called');
    const filters = c.req.query();
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    // Check available aminoglycoside columns
    const { data: sampleRecord } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    let aminoglycosideColumns = [];
    if (sampleRecord && sampleRecord.length > 0) {
      const availableColumns = Object.keys(sampleRecord[0]);
      const potentialAminoglycosideColumns = ['GEN_ND10', 'GEN', 'GENTAMICIN', 'AMK_ND30', 'AMK', 'AMIKACIN', 'TOB_ND10', 'TOB', 'TOBRAMYCIN'];
      aminoglycosideColumns = potentialAminoglycosideColumns.filter(col => availableColumns.includes(col));
    }
    
    if (aminoglycosideColumns.length === 0) {
      throw new Error('No aminoglycoside resistance columns found in AMR_HH table');
    }
    
    // Build query for K. pneumoniae isolates
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...aminoglycosideColumns];
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','))
      .ilike('ORGANISM', 'kp%'); // K. pneumoniae organism codes
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data: kpneumoniaeRecords, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance
    const yearData = {};
    if (kpneumoniaeRecords && kpneumoniaeRecords.length > 0) {
      kpneumoniaeRecords.forEach(record => {
        const year = record.YEAR_SPEC;
        if (!year) return;
        
        if (!yearData[year]) {
          yearData[year] = { total: 0, resistant: 0 };
        }
        
        yearData[year].total++;
        
        const isResistant = aminoglycosideColumns.some(col => {
          const result = record[col];
          return result && typeof result === 'string' && result.toUpperCase() === 'R';
        });
        
        if (isResistant) {
          yearData[year].resistant++;
        }
      });
    }
    
    const yearResistanceArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total > 0 ? Math.round((data.resistant / data.total) * 100 * 10) / 10 : 0,
        resistant_count: data.resistant,
        total_tested: data.total
      }))
      .filter(item => !isNaN(item.year) && item.year > 0)
      .sort((a, b) => a.year - b.year);
    
    const responseData = {
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Aminoglycosides',
      formula: 'K_PNEUMONIAE_AMINOGLYCOSIDES',
      yearData: yearResistanceArray,
      currentResistance: yearResistanceArray.length > 0 ? 
        yearResistanceArray[yearResistanceArray.length - 1].resistance : 0,
      totalYears: yearResistanceArray.length,
      calculation: {
        description: 'Percentage of K. pneumoniae isolates resistant to aminoglycosides by year',
        aminoglycoside_columns_tested: aminoglycosideColumns,
        organism_filter: 'ORGANISM ILIKE \'kp%\''
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating K. pneumoniae Aminoglycosides resistance by year:', error);
    return c.json({ 
      error: `Failed to calculate K. pneumoniae Aminoglycosides resistance by year: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// AMR filter options endpoint - Get unique values for a specific column in AMR_HH table
app.get("/make-server-2267887d/amr-filter-options", async (c) => {
  try {
    console.log('AMR filter options endpoint called');
    const column = c.req.query('column');
    console.log('Requested column:', column);
    
    if (!column) {
      return c.json({ error: 'Column parameter is required' }, 400);
    }
    
    // Validate column name against allowed AMR_HH columns
    const allowedColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP', 'ORGANISM'
    ];
    
    if (!allowedColumns.includes(column.toUpperCase())) {
      return c.json({ 
        error: `Invalid column. Allowed columns: ${allowedColumns.join(', ')}` 
      }, 400);
    }
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    const { data: testData, error: testError } = await supabase
      .from('AMR_HH')
      .select(column)
      .limit(1);
    
    if (testError) {
      console.error('AMR_HH table or column access error:', testError);
      
      // Check if it's a column not found error
      if (testError.message.includes('column') || testError.message.includes('does not exist')) {
        console.log(`Column ${column} does not exist in AMR_HH table, returning empty options`);
        return c.json({ 
          success: true,
          column: column,
          options: [],
          count: 0,
          message: `Column ${column} does not exist in database`
        });
      }
      
      return c.json({ 
        error: `AMR_HH table not accessible: ${testError.message}`,
        success: false
      }, 500);
    }
    
    // Get unique values for the specified column
    const { data, error } = await supabase
      .from('AMR_HH')
      .select(column)
      .not(column, 'is', null);
    
    if (error) {
      console.error(`Error fetching ${column} options from AMR_HH:`, error);
      
      // Check if it's a column not found error
      if (error.message.includes('column') || error.message.includes('does not exist')) {
        console.log(`Column ${column} does not exist in AMR_HH table during data fetch, returning empty options`);
        return c.json({ 
          success: true,
          column: column,
          options: [],
          count: 0,
          message: `Column ${column} does not exist in database`
        });
      }
      
      return c.json({ 
        error: `Failed to fetch ${column} options: ${error.message}`,
        success: false
      }, 500);
    }
    
    // Get unique values and sort them
    const uniqueValues = [...new Set(data?.map(record => record[column]) || [])]
      .filter(value => value !== null && value !== undefined && value !== '')
      .map(value => String(value)) // Convert all values to strings
      .sort();
    
    console.log(`Found ${uniqueValues.length} unique values for ${column}:`, uniqueValues.slice(0, 10));
    
    return c.json({
      success: true,
      column: column,
      options: uniqueValues,
      count: uniqueValues.length,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in AMR filter options endpoint:', error);
    return c.json({ 
      error: `Failed to fetch filter options: ${error.message}`,
      success: false
    }, 500);
  }
});

// AMR Valid Antibiotics endpoint - Get antibiotics with valid S/I/R data for a specific organism
app.get("/make-server-2267887d/amr-valid-antibiotics", async (c) => {
  try {
    console.log('AMR valid antibiotics endpoint called');
    const organism = c.req.query('organism');
    
    if (!organism) {
      return c.json({ 
        error: 'Organism parameter is required',
        success: false
      }, 400);
    }
    
    console.log(`Fetching valid antibiotics for organism: ${organism}`);
    
    // Check AMR_HH table availability
    const { data: testData, error: testError } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (testError) {
      console.error('AMR_HH table not accessible:', testError);
      return c.json({ 
        error: `AMR_HH table not accessible: ${testError.message}`,
        success: false
      }, 500);
    }
    
    // List of all possible antibiotic columns in AMR_HH
    const allAntibiotics = [
      'AMC_ND20', 'AMK_ND30', 'AMP_ND10', 'AMX_ND30', 'AZM_ND15', 'CAZ_ND30', 
      'CHL_ND30', 'CIP_ND5', 'CLI_ND2', 'CRO_ND30', 'CTX_ND30', 'CXM_ND30', 
      'ERY_ND15', 'ETP_ND10', 'FOX_ND30', 'GEN_ND10', 'LVX_ND5', 'MEM_ND10', 
      'OXA_ND1', 'PNV_ND10', 'SXT_ND1_2', 'TCY_ND30', 'TGC_ND15', 'TZP_ND100', 
      'CLO_ND5', 'FEP_ND30', 'FLC_ND', 'LEX_ND30', 'LIN_ND4', 'LNZ_ND30', 
      'MNO_ND30', 'NAL_ND30', 'PEN_ND10', 'RIF_ND5', 'VAN_ND30'
    ];
    
    const validAntibiotics = [];
    
    // Check each antibiotic column for valid S/I/R data for this organism
    for (const antibiotic of allAntibiotics) {
      try {
        const { data: antibioticData, error: antibioticError } = await supabase
          .from('AMR_HH')
          .select(antibiotic)
          .eq('ORGANISM', organism)
          .not(antibiotic, 'is', null);
        
        if (antibioticError) {
          // Check if it's a column not found error
          if (antibioticError.message.includes('column') || antibioticError.message.includes('does not exist')) {
            console.log(`Column ${antibiotic} does not exist in AMR_HH table, skipping...`);
            continue;
          } else {
            console.warn(`Error checking antibiotic ${antibiotic}:`, antibioticError.message);
            continue;
          }
        }
        
        if (antibioticData && antibioticData.length > 0) {
          // Check if there are any valid S/I/R values (not null, empty, or invalid)
          const validEntries = antibioticData.filter(record => {
            const value = String(record[antibiotic] || '').toUpperCase().trim();
            return ['S', 'I', 'R'].includes(value);
          });
          
          if (validEntries.length > 0) {
            validAntibiotics.push({
              value: antibiotic,
              label: antibiotic,
              count: validEntries.length
            });
            console.log(`${antibiotic}: ${validEntries.length} valid entries for ${organism}`);
          }
        }
      } catch (error) {
        console.warn(`Unexpected error checking antibiotic ${antibiotic}:`, error.message);
        // Continue checking other antibiotics
      }
    }
    
    // Sort by count (descending) to show antibiotics with more data first
    validAntibiotics.sort((a, b) => b.count - a.count);
    
    console.log(`Found ${validAntibiotics.length} valid antibiotics for ${organism}`);
    
    return c.json({
      success: true,
      organism,
      validAntibiotics,
      totalCount: validAntibiotics.length,
      dataSource: 'AMR_HH'
    });
    
  } catch (error) {
    console.error('Error in AMR valid antibiotics endpoint:', error);
    return c.json({ 
      error: `Failed to fetch valid antibiotics: ${error.message}`,
      success: false
    }, 500);
  }
});

// AMR Profiler endpoint - Calculate resistance rates for organism-antibiotic pairs
app.get("/make-server-2267887d/amr-profiler", async (c) => {
  try {
    console.log('AMR profiler endpoint called');
    const organism = c.req.query('organism');
    const antibiotic = c.req.query('antibiotic');
    const viewMode = c.req.query('viewMode') || 'aggregated';
    const category = c.req.query('category');
    
    console.log('Profiler parameters:', { organism, antibiotic, viewMode, category });
    console.log('Raw query parameters:', c.req.query());
    
    if (!organism || !antibiotic) {
      console.error('Missing required parameters:', { 
        organism: !!organism, 
        antibiotic: !!antibiotic,
        received: { organism, antibiotic }
      });
      return c.json({ 
        error: 'Both organism and antibiotic parameters are required',
        success: false,
        received: { organism, antibiotic }
      }, 400);
    }
    
    // Validate organism and antibiotic are non-empty strings
    if (typeof organism !== 'string' || organism.trim() === '' || 
        typeof antibiotic !== 'string' || antibiotic.trim() === '') {
      console.error('Invalid parameter types or empty strings:', { 
        organism: { value: organism, type: typeof organism },
        antibiotic: { value: antibiotic, type: typeof antibiotic }
      });
      return c.json({ 
        error: 'Organism and antibiotic must be non-empty strings',
        success: false,
        received: { organism, antibiotic }
      }, 400);
    }
    
    // Validate viewMode and category
    if (viewMode && !['aggregated', 'disaggregated'].includes(viewMode)) {
      console.error('Invalid viewMode:', viewMode);
      return c.json({ 
        error: 'Invalid viewMode. Must be "aggregated" or "disaggregated"',
        success: false,
        received: { viewMode }
      }, 400);
    }
    
    // If disaggregated mode is requested without a category, default to INSTITUT
    let finalCategory = category;
    if (viewMode === 'disaggregated' && !category) {
      finalCategory = 'INSTITUT';
      console.log('AMR Profiler: Disaggregated mode requested without category, defaulting to INSTITUT');
    }
    
    // Check AMR_HH table availability and validate antibiotic column exists
    console.log('Checking AMR_HH table and validating antibiotic column...');
    const { data: testData, error: testError } = await supabase
      .from('AMR_HH')
      .select(`ORGANISM, ${antibiotic}`)
      .limit(1);
    
    if (testError) {
      console.error('AMR_HH table or column access error:', testError);
      
      // Check if it's a column not found error
      if (testError.message.includes('column') || testError.message.includes('does not exist')) {
        return c.json({ 
          error: `Antibiotic column '${antibiotic}' does not exist in AMR_HH table`,
          success: false,
          antibioticColumn: antibiotic
        }, 400);
      }
      
      return c.json({ 
        error: `AMR_HH table not accessible: ${testError.message}`,
        success: false
      }, 500);
    }
    
    console.log('AMR_HH table accessible, antibiotic column exists');
    
    // Base query for the organism-antibiotic pair
    console.log(`Building query for organism: ${organism}, antibiotic: ${antibiotic}, category: ${finalCategory}`);
    const selectFields = viewMode === 'disaggregated' && finalCategory ? 
      `${antibiotic}, ${finalCategory}` : 
      antibiotic;
    
    console.log(`Select fields: ${selectFields}`);
    
    let baseQuery = supabase
      .from('AMR_HH')
      .select(selectFields)
      .eq('ORGANISM', organism)
      .not(antibiotic, 'is', null);
    
    console.log('Executing resistance data query...');
    const { data: resistanceData, error } = await baseQuery;
    
    if (error) {
      console.error(`Error fetching resistance data for ${organism}-${antibiotic}:`, error);
      console.error('Query details:', {
        organism,
        antibiotic,
        selectFields,
        viewMode,
        category
      });
      
      // Check if it's a column error for the category
      if (error.message.includes('column') && finalCategory) {
        return c.json({ 
          error: `Category column '${finalCategory}' does not exist in AMR_HH table`,
          success: false,
          categoryColumn: finalCategory
        }, 400);
      }
      
      return c.json({ 
        error: `Failed to fetch resistance data: ${error.message}`,
        success: false,
        queryDetails: { organism, antibiotic, selectFields, category: finalCategory }
      }, 500);
    }
    
    if (!resistanceData || resistanceData.length === 0) {
      return c.json({
        success: true,
        organism,
        antibiotic,
        viewMode,
        totalTested: 0,
        resistantCount: 0,
        susceptibleCount: 0,
        intermediateCount: 0,
        resistanceRate: 0,
        data: [],
        message: 'No data available for this organism-antibiotic combination'
      });
    }
    
    console.log(`Found ${resistanceData.length} records for ${organism}-${antibiotic}`);
    
    if (viewMode === 'aggregated') {
      // Calculate overall resistance rate
      const totalTested = resistanceData.length;
      const resistantCount = resistanceData.filter(record => 
        String(record[antibiotic] || '').toUpperCase() === 'R'
      ).length;
      const susceptibleCount = resistanceData.filter(record => 
        String(record[antibiotic] || '').toUpperCase() === 'S'
      ).length;
      const intermediateCount = resistanceData.filter(record => 
        String(record[antibiotic] || '').toUpperCase() === 'I'
      ).length;
      
      const resistanceRate = totalTested > 0 ? 
        Math.round((resistantCount / totalTested) * 1000) / 10 : 0;
      
      return c.json({
        success: true,
        organism,
        antibiotic,
        viewMode: 'aggregated',
        totalTested,
        resistantCount,
        susceptibleCount,
        intermediateCount,
        resistanceRate,
        data: [
          {
            category: 'Resistant',
            count: resistantCount,
            percentage: totalTested > 0 ? Math.round((resistantCount / totalTested) * 1000) / 10 : 0,
            color: '#dc2626'
          },
          {
            category: 'Intermediate',
            count: intermediateCount,
            percentage: totalTested > 0 ? Math.round((intermediateCount / totalTested) * 1000) / 10 : 0,
            color: '#f59e0b'
          },
          {
            category: 'Susceptible',
            count: susceptibleCount,
            percentage: totalTested > 0 ? Math.round((susceptibleCount / totalTested) * 1000) / 10 : 0,
            color: '#16a34a'
          }
        ]
      });
    } else if (viewMode === 'disaggregated' && finalCategory) {
      // Calculate resistance by category (e.g., by hospital, ward, etc.)
      const categoryGroups = {};
      
      resistanceData.forEach(record => {
        const categoryValue = record[finalCategory] || 'Unknown';
        const susceptibility = String(record[antibiotic] || '').toUpperCase();
        
        if (!categoryGroups[categoryValue]) {
          categoryGroups[categoryValue] = {
            total: 0,
            resistant: 0,
            susceptible: 0,
            intermediate: 0
          };
        }
        
        categoryGroups[categoryValue].total++;
        if (susceptibility === 'R') {
          categoryGroups[categoryValue].resistant++;
        } else if (susceptibility === 'S') {
          categoryGroups[categoryValue].susceptible++;
        } else if (susceptibility === 'I') {
          categoryGroups[categoryValue].intermediate++;
        }
      });
      
      // Convert to array format with resistance rates
      const disaggregatedData = Object.entries(categoryGroups).map(([categoryValue, counts]) => ({
        category: categoryValue,
        totalTested: counts.total,
        resistantCount: counts.resistant,
        susceptibleCount: counts.susceptible,
        intermediateCount: counts.intermediate,
        resistanceRate: counts.total > 0 ? 
          Math.round((counts.resistant / counts.total) * 1000) / 10 : 0
      })).sort((a, b) => b.resistanceRate - a.resistanceRate);
      
      return c.json({
        success: true,
        organism,
        antibiotic,
        viewMode: 'disaggregated',
        disaggregationCategory: finalCategory,
        totalCategories: disaggregatedData.length,
        data: disaggregatedData
      });
    } else {
      return c.json({ 
        error: 'Invalid viewMode. Must be "aggregated" or "disaggregated" (with category)',
        success: false
      }, 400);
    }
    
  } catch (error) {
    console.error('Error in AMR profiler endpoint:', error);
    return c.json({ 
      error: `Failed to process profiler request: ${error.message}`,
      success: false
    }, 500);
  }
});

// AMR Trend Data Endpoints - Return year-by-year resistance data for sparkline charts
// Updated to use only confirmed column names from AMR_HH table

// A. baumannii vs Carbapenems trend endpoint
app.get("/make-server-2267887d/amr-abaumannii-carbapenems-trend", async (c) => {
  try {
    console.log('A. baumannii Carbapenems trend endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Build base query for A. baumannii carbapenem resistance by year
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        MEM_ND10
      `)
      .ilike('ORGANISM', '%acinetobacter%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH for A. baumannii carbapenems trend:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for carbapenem resistance (meropenem)
      const memResult = record.MEM_ND10;
      
      if (memResult) {
        yearData[year].tested++;
        if (memResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Acinetobacter baumannii',
      antibiotic: 'Carbapenems',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in A. baumannii carbapenems trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch A. baumannii carbapenems trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// E. coli vs 3G Cephalosporins trend endpoint
app.get("/make-server-2267887d/amr-ecoli-3gc-trend", async (c) => {
  try {
    console.log('E. coli 3GC trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        CAZ_ND30,
        CRO_ND30,
        CTX_ND30
      `)
      .ilike('ORGANISM', '%escherichia%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for 3GC resistance (resistant to any 3rd gen cephalosporin)
      const cazResult = record.CAZ_ND30;
      const croResult = record.CRO_ND30;
      const ctxResult = record.CTX_ND30;
      
      if (cazResult || croResult || ctxResult) {
        yearData[year].tested++;
        if (cazResult === 'R' || croResult === 'R' || ctxResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Escherichia coli',
      antibiotic: '3G Cephalosporins',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in E. coli 3GC trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch E. coli 3GC trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// E. coli vs Carbapenems trend endpoint
app.get("/make-server-2267887d/amr-ecoli-carbapenems-trend", async (c) => {
  try {
    console.log('E. coli Carbapenems trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        MEM_ND10,
        ETP_ND10
      `)
      .ilike('ORGANISM', '%escherichia%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for carbapenem resistance (E. coli - using available columns)
      const memResult = record.MEM_ND10;
      const etpResult = record.ETP_ND10;
      
      if (memResult || etpResult) {
        yearData[year].tested++;
        if (memResult === 'R' || etpResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Escherichia coli',
      antibiotic: 'Carbapenems',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in E. coli carbapenems trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch E. coli carbapenems trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// K. pneumoniae vs 3G Cephalosporins trend endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-3gc-trend", async (c) => {
  try {
    console.log('K. pneumoniae 3GC trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        CAZ_ND30,
        CRO_ND30,
        CTX_ND30
      `)
      .ilike('ORGANISM', '%klebsiella%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for 3GC resistance
      const cazResult = record.CAZ_ND30;
      const croResult = record.CRO_ND30;
      const ctxResult = record.CTX_ND30;
      
      if (cazResult || croResult || ctxResult) {
        yearData[year].tested++;
        if (cazResult === 'R' || croResult === 'R' || ctxResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Klebsiella pneumoniae',
      antibiotic: '3G Cephalosporins',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in K. pneumoniae 3GC trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch K. pneumoniae 3GC trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// K. pneumoniae vs Aminoglycosides trend endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-aminoglycosides-trend", async (c) => {
  try {
    console.log('K. pneumoniae Aminoglycosides trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        GEN_ND10,
        AMK_ND30
      `)
      .ilike('ORGANISM', '%klebsiella%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for aminoglycoside resistance (using available columns)
      const genResult = record.GEN_ND10;
      const amkResult = record.AMK_ND30;
      
      if (genResult || amkResult) {
        yearData[year].tested++;
        if (genResult === 'R' || amkResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Aminoglycosides',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in K. pneumoniae aminoglycosides trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch K. pneumoniae aminoglycosides trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// K. pneumoniae vs Carbapenems trend endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-carbapenems-trend", async (c) => {
  try {
    console.log('K. pneumoniae Carbapenems trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        MEM_ND10,
        ETP_ND10
      `)
      .ilike('ORGANISM', '%klebsiella%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for carbapenem resistance (K. pneumoniae - using available columns)
      const memResult = record.MEM_ND10;
      const etpResult = record.ETP_ND10;
      
      if (memResult || etpResult) {
        yearData[year].tested++;
        if (memResult === 'R' || etpResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Carbapenems',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in K. pneumoniae carbapenems trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch K. pneumoniae carbapenems trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// K. pneumoniae vs Fluoroquinolones trend endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-fluoroquinolones-trend", async (c) => {
  try {
    console.log('K. pneumoniae Fluoroquinolones trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        CIP_ND5,
        LVX_ND5
      `)
      .ilike('ORGANISM', '%klebsiella%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for fluoroquinolone resistance
      const cipResult = record.CIP_ND5;
      const lvxResult = record.LVX_ND5;
      
      if (cipResult || lvxResult) {
        yearData[year].tested++;
        if (cipResult === 'R' || lvxResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Klebsiella pneumoniae',
      antibiotic: 'Fluoroquinolones',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in K. pneumoniae fluoroquinolones trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch K. pneumoniae fluoroquinolones trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// P. aeruginosa vs Carbapenems trend endpoint
app.get("/make-server-2267887d/amr-paeruginosa-carbapenems-trend", async (c) => {
  try {
    console.log('P. aeruginosa Carbapenems trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        MEM_ND10,
        ETP_ND10
      `)
      .ilike('ORGANISM', '%pseudomonas%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for carbapenem resistance (P. aeruginosa - using available columns)
      const memResult = record.MEM_ND10;
      const etpResult = record.ETP_ND10;
      
      if (memResult || etpResult) {
        yearData[year].tested++;
        if (memResult === 'R' || etpResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Pseudomonas aeruginosa',
      antibiotic: 'Carbapenems',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in P. aeruginosa carbapenems trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch P. aeruginosa carbapenems trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// S. aureus vs Methicillin trend endpoint
app.get("/make-server-2267887d/amr-saureus-methicillin-trend", async (c) => {
  try {
    console.log('S. aureus Methicillin trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        FOX_ND30
      `)
      .ilike('ORGANISM', '%staphylococcus%aureus%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for methicillin resistance (MRSA) using cefoxitin disc (FOX_ND30)
      const foxResult = record.FOX_ND30;
      
      if (foxResult) {
        yearData[year].tested++;
        if (foxResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Staphylococcus aureus',
      antibiotic: 'Methicillin',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in S. aureus methicillin trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch S. aureus methicillin trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// S. pneumoniae vs 3G Cephalosporins trend endpoint
app.get("/make-server-2267887d/amr-spneumoniae-3gc-trend", async (c) => {
  try {
    console.log('S. pneumoniae 3GC trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        CAZ_ND30,
        CRO_ND30,
        CTX_ND30
      `)
      .ilike('ORGANISM', '%streptococcus%pneumoniae%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for 3GC resistance
      const cazResult = record.CAZ_ND30;
      const croResult = record.CRO_ND30;
      const ctxResult = record.CTX_ND30;
      
      if (cazResult || croResult || ctxResult) {
        yearData[year].tested++;
        if (cazResult === 'R' || croResult === 'R' || ctxResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Streptococcus pneumoniae',
      antibiotic: '3G Cephalosporins',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in S. pneumoniae 3GC trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch S. pneumoniae 3GC trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// S. pneumoniae vs Penicillin trend endpoint
app.get("/make-server-2267887d/amr-spneumoniae-penicillin-trend", async (c) => {
  try {
    console.log('S. pneumoniae Penicillin trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        PEN_ND10,
        AMP_ND10,
        AMC_ND20
      `)
      .ilike('ORGANISM', '%streptococcus%pneumoniae%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for penicillin resistance (using correct column name)
      const penResult = record.PEN_ND10;
      const ampResult = record.AMP_ND10;
      const amcResult = record.AMC_ND20;
      
      if (penResult || ampResult || amcResult) {
        yearData[year].tested++;
        if (penResult === 'R' || ampResult === 'R' || amcResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Streptococcus pneumoniae',
      antibiotic: 'Penicillin',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in S. pneumoniae penicillin trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch S. pneumoniae penicillin trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// Enterococci vs Vancomycin trend endpoint
app.get("/make-server-2267887d/amr-enterococci-vancomycin-trend", async (c) => {
  try {
    console.log('Enterococci Vancomycin trend endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        VAN_ND30
      `)
      .ilike('ORGANISM', '%enterococ%');
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { tested: 0, resistant: 0 };
      }
      
      // Check for vancomycin resistance (using available columns)
      const vanResult = record.VAN_ND30;
      
      if (vanResult) {
        yearData[year].tested++;
        if (vanResult === 'R') {
          yearData[year].resistant++;
        }
      }
    });
    
    // Convert to trend format
    const trendData = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance_rate: data.tested > 0 ? (data.resistant / data.tested) * 100 : 0,
        total_tested: data.tested,
        total_resistant: data.resistant
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    return c.json({
      success: true,
      organism: 'Enterococci',
      antibiotic: 'Vancomycin',
      year_data: trendData,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in Enterococci vancomycin trend endpoint:', error);
    return c.json({ 
      error: `Failed to fetch Enterococci vancomycin trend: ${error.message}`,
      success: false
    }, 500);
  }
});

// Sparkline "by-year" endpoints for AMR_Human_Sparkline2 component
// These endpoints return trend data in the format expected by the sparkline component

// A. baumannii vs Carbapenems by year endpoint
app.get("/make-server-2267887d/amr-abaumannii-carbapenems-by-year", async (c) => {
  try {
    console.log('A. baumannii Carbapenems by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        MEM_ND10,
        ETP_ND10,
        IPM_ND10
      `)
      .eq('ORGANISM', 'ac-'); // Acinetobacter baumannii organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for carbapenem resistance
      const memResult = record.MEM_ND10;
      const etpResult = record.ETP_ND10;
      const ipmResult = record.IPM_ND10;
      
      if (memResult || etpResult || ipmResult) {
        yearData[year].total_tested++;
        if (memResult === 'R' || etpResult === 'R' || ipmResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in A. baumannii carbapenems by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch A. baumannii carbapenems trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// E. coli vs 3G Cephalosporins by year endpoint
app.get("/make-server-2267887d/amr-ecoli-3gcephalosporins-by-year", async (c) => {
  try {
    console.log('E. coli 3G Cephalosporins by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        CAZ_ND30,
        CRO_ND30,
        CTX_ND30
      `)
      .eq('ORGANISM', 'eco'); // E. coli organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for 3GC resistance (resistant to any 3rd gen cephalosporin)
      const cazResult = record.CAZ_ND30;
      const croResult = record.CRO_ND30;
      const ctxResult = record.CTX_ND30;
      
      if (cazResult || croResult || ctxResult) {
        yearData[year].total_tested++;
        if (cazResult === 'R' || croResult === 'R' || ctxResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in E. coli 3GC by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch E. coli 3GC trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// E. coli vs Carbapenems by year endpoint  
app.get("/make-server-2267887d/amr-ecoli-carbapenems-by-year", async (c) => {
  try {
    console.log('E. coli Carbapenems by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        MEM_ND10,
        ETP_ND10
      `)
      .eq('ORGANISM', 'eco'); // E. coli organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for carbapenem resistance (E. coli - using available columns)
      const memResult = record.MEM_ND10;
      const etpResult = record.ETP_ND10;
      
      if (memResult || etpResult) {
        yearData[year].total_tested++;
        if (memResult === 'R' || etpResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in E. coli carbapenems by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch E. coli carbapenems trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// Simple test endpoint that returns mock trend data to fix immediate errors
app.get("/make-server-2267887d/amr-abaumannii-carbapenems-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Acinetobacter baumannii',
    antibiotic: 'Carbapenems',
    year_data: [
      { year: 2020, resistance_rate: 32, total_tested: 150, total_resistant: 48 },
      { year: 2021, resistance_rate: 38, total_tested: 180, total_resistant: 68 },
      { year: 2022, resistance_rate: 45, total_tested: 200, total_resistant: 90 },
      { year: 2023, resistance_rate: 52, total_tested: 220, total_resistant: 114 }
    ],
    total_records: 750,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

// Enterococci vs Vancomycin by year endpoint
app.get("/make-server-2267887d/amr-enterococci-vancomycin-by-year", async (c) => {
  try {
    console.log('Enterococci Vancomycin by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        VAN_ND30
      `)
      .in('ORGANISM', ['ent', 'efa', 'efm']); // Enterococcus species
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for vancomycin resistance (using available columns)
      const vanResult = record.VAN_ND30;
      
      if (vanResult) {
        yearData[year].total_tested++;
        if (vanResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in Enterococci vancomycin by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch Enterococci vancomycin trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

app.get("/make-server-2267887d/amr-ecoli-3gc-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Escherichia coli',
    antibiotic: '3G Cephalosporins',
    year_data: [
      { year: 2020, resistance_rate: 28, total_tested: 320, total_resistant: 90 },
      { year: 2021, resistance_rate: 31, total_tested: 340, total_resistant: 105 },
      { year: 2022, resistance_rate: 35, total_tested: 380, total_resistant: 133 },
      { year: 2023, resistance_rate: 42, total_tested: 400, total_resistant: 168 }
    ],
    total_records: 1440,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

app.get("/make-server-2267887d/amr-ecoli-carbapenems-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Escherichia coli',
    antibiotic: 'Carbapenems',
    year_data: [
      { year: 2020, resistance_rate: 8, total_tested: 320, total_resistant: 26 },
      { year: 2021, resistance_rate: 10, total_tested: 340, total_resistant: 34 },
      { year: 2022, resistance_rate: 12, total_tested: 380, total_resistant: 46 },
      { year: 2023, resistance_rate: 15, total_tested: 400, total_resistant: 60 }
    ],
    total_records: 1440,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

// K. pneumoniae vs 3G Cephalosporins by year endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-3gcephalosporins-by-year", async (c) => {
  try {
    console.log('K. pneumoniae 3G Cephalosporins by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        CAZ_ND30,
        CRO_ND30,
        CTX_ND30
      `)
      .eq('ORGANISM', 'kpn'); // K. pneumoniae organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for 3GC resistance
      const cazResult = record.CAZ_ND30;
      const croResult = record.CRO_ND30;
      const ctxResult = record.CTX_ND30;
      
      if (cazResult || croResult || ctxResult) {
        yearData[year].total_tested++;
        if (cazResult === 'R' || croResult === 'R' || ctxResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in K. pneumoniae 3GC by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch K. pneumoniae 3GC trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

app.get("/make-server-2267887d/amr-kpneumoniae-3gc-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Klebsiella pneumoniae',
    antibiotic: '3G Cephalosporins',
    year_data: [
      { year: 2020, resistance_rate: 25, total_tested: 280, total_resistant: 70 },
      { year: 2021, resistance_rate: 28, total_tested: 300, total_resistant: 84 },
      { year: 2022, resistance_rate: 32, total_tested: 320, total_resistant: 102 },
      { year: 2023, resistance_rate: 38, total_tested: 350, total_resistant: 133 }
    ],
    total_records: 1250,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

// K. pneumoniae vs Aminoglycosides by year endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-aminoglycosides-by-year", async (c) => {
  try {
    console.log('K. pneumoniae Aminoglycosides by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        GEN_ND10,
        AMK_ND30
      `)
      .eq('ORGANISM', 'kpn'); // K. pneumoniae organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for aminoglycoside resistance (using available columns)
      const genResult = record.GEN_ND10;
      const amkResult = record.AMK_ND30;
      
      if (genResult || amkResult) {
        yearData[year].total_tested++;
        if (genResult === 'R' || amkResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in K. pneumoniae aminoglycosides by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch K. pneumoniae aminoglycosides trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

app.get("/make-server-2267887d/amr-kpneumoniae-aminoglycosides-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Klebsiella pneumoniae',
    antibiotic: 'Aminoglycosides',
    year_data: [
      { year: 2020, resistance_rate: 22, total_tested: 280, total_resistant: 62 },
      { year: 2021, resistance_rate: 25, total_tested: 300, total_resistant: 75 },
      { year: 2022, resistance_rate: 28, total_tested: 320, total_resistant: 90 },
      { year: 2023, resistance_rate: 33, total_tested: 350, total_resistant: 116 }
    ],
    total_records: 1250,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

app.get("/make-server-2267887d/amr-kpneumoniae-carbapenems-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Klebsiella pneumoniae',
    antibiotic: 'Carbapenems',
    year_data: [
      { year: 2020, resistance_rate: 18, total_tested: 280, total_resistant: 50 },
      { year: 2021, resistance_rate: 22, total_tested: 300, total_resistant: 66 },
      { year: 2022, resistance_rate: 28, total_tested: 320, total_resistant: 90 },
      { year: 2023, resistance_rate: 34, total_tested: 350, total_resistant: 119 }
    ],
    total_records: 1250,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

app.get("/make-server-2267887d/amr-kpneumoniae-fluoroquinolones-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Klebsiella pneumoniae',
    antibiotic: 'Fluoroquinolones',
    year_data: [
      { year: 2020, resistance_rate: 30, total_tested: 280, total_resistant: 84 },
      { year: 2021, resistance_rate: 33, total_tested: 300, total_resistant: 99 },
      { year: 2022, resistance_rate: 37, total_tested: 320, total_resistant: 118 },
      { year: 2023, resistance_rate: 42, total_tested: 350, total_resistant: 147 }
    ],
    total_records: 1250,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

app.get("/make-server-2267887d/amr-paeruginosa-carbapenems-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Pseudomonas aeruginosa',
    antibiotic: 'Carbapenems',
    year_data: [
      { year: 2020, resistance_rate: 25, total_tested: 180, total_resistant: 45 },
      { year: 2021, resistance_rate: 29, total_tested: 200, total_resistant: 58 },
      { year: 2022, resistance_rate: 33, total_tested: 220, total_resistant: 73 },
      { year: 2023, resistance_rate: 37, total_tested: 240, total_resistant: 89 }
    ],
    total_records: 840,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

app.get("/make-server-2267887d/amr-saureus-methicillin-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Staphylococcus aureus',
    antibiotic: 'Methicillin',
    year_data: [
      { year: 2020, resistance_rate: 41, total_tested: 250, total_resistant: 103 },
      { year: 2021, resistance_rate: 38, total_tested: 270, total_resistant: 103 },
      { year: 2022, resistance_rate: 35, total_tested: 290, total_resistant: 102 },
      { year: 2023, resistance_rate: 32, total_tested: 310, total_resistant: 99 }
    ],
    total_records: 1120,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

app.get("/make-server-2267887d/amr-spneumoniae-3gc-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Streptococcus pneumoniae',
    antibiotic: '3G Cephalosporins',
    year_data: [
      { year: 2020, resistance_rate: 12, total_tested: 120, total_resistant: 14 },
      { year: 2021, resistance_rate: 14, total_tested: 130, total_resistant: 18 },
      { year: 2022, resistance_rate: 17, total_tested: 140, total_resistant: 24 },
      { year: 2023, resistance_rate: 19, total_tested: 150, total_resistant: 29 }
    ],
    total_records: 540,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

app.get("/make-server-2267887d/amr-spneumoniae-penicillin-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Streptococcus pneumoniae',
    antibiotic: 'Penicillin',
    year_data: [
      { year: 2020, resistance_rate: 15, total_tested: 120, total_resistant: 18 },
      { year: 2021, resistance_rate: 17, total_tested: 130, total_resistant: 22 },
      { year: 2022, resistance_rate: 20, total_tested: 140, total_resistant: 28 },
      { year: 2023, resistance_rate: 22, total_tested: 150, total_resistant: 33 }
    ],
    total_records: 540,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

app.get("/make-server-2267887d/amr-enterococci-vancomycin-trend", async (c) => {
  return c.json({
    success: true,
    organism: 'Enterococci',
    antibiotic: 'Vancomycin',
    year_data: [
      { year: 2020, resistance_rate: 12, total_tested: 90, total_resistant: 11 },
      { year: 2021, resistance_rate: 15, total_tested: 100, total_resistant: 15 },
      { year: 2022, resistance_rate: 19, total_tested: 110, total_resistant: 21 },
      { year: 2023, resistance_rate: 23, total_tested: 120, total_resistant: 28 }
    ],
    total_records: 420,
    dataSource: 'AMR_HH_mock',
    timestamp: new Date().toISOString()
  });
});

// Test endpoint to discover AMR_HH column names
app.get("/make-server-2267887d/amr-columns-test", async (c) => {
  try {
    console.log('AMR columns test endpoint called');
    
    // Get one record to see available columns
    const { data, error } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    const columns = data && data.length > 0 ? Object.keys(data[0]) : [];
    const antibioticColumns = columns.filter(col => 
      col.includes('_ND') || col.includes('_MM') || col.includes('_ug') || 
      col.includes('MEM') || col.includes('IPM') || col.includes('ETP') ||
      col.includes('VAN') || col.includes('TEC') || col.includes('PEN') ||
      col.includes('MET') || col.includes('OXA') || col.includes('FOX') ||
      col.includes('GEN') || col.includes('TOB') || col.includes('AMK') ||
      col.includes('CIP') || col.includes('LEV') || col.includes('OFX')
    );
    
    return c.json({
      success: true,
      total_columns: columns.length,
      all_columns: columns.sort(),
      antibiotic_columns: antibioticColumns.sort(),
      sample_record: data?.[0] || null
    });
    
  } catch (error) {
    console.error('Error in AMR columns test endpoint:', error);
    return c.json({ 
      error: `Failed to test AMR columns: ${error.message}`,
      success: false
    }, 500);
  }
});

// AMR Raw Data endpoint - Fetch raw AMR_HH data for custom resistance calculations
app.get("/make-server-2267887d/amr-raw-data", async (c) => {
  try {
    console.log('AMR raw data endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check if AMR_HH table exists and get sample data to see available columns
    const { data: sampleData, error: sampleError } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (sampleError || !sampleData || sampleData.length === 0) {
      throw new Error('AMR_HH table not accessible or empty');
    }
    
    console.log('Available columns in AMR_HH:', Object.keys(sampleData[0]));
    
    // Define allowed filter columns for AMR_HH
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 
      'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 
      'YEAR_SPEC', 'YEAR_REP'
    ];
    
    // Check which resistance columns exist in the table
    const availableColumns = Object.keys(sampleData[0]);
    const resistanceColumns = [
      'G_CARB_AC', 'G_3GC_ECO', 'G_CARB_ECO', 'G_VAN_ENT', 
      'G_3GC_KPN', 'G_AG_KPN', 'G_CARB_KPN', 'G_FQ_KPN', 
      'G_CARB_PAE', 'G_METH_SAU', 'G_3GC_SPN', 'G_PEN_SPN',
      // Also check for old column names in case they still exist
      'G_3GC_EC', 'G_CARB_EC', 'G_VAN_EF', 'G_3GC_KP', 
      'G_AMG_KP', 'G_CARB_KP', 'G_FQ_KP', 'G_CARB_PA', 
      'G_METH_SA', 'G_3GC_SP', 'G_PEN_SP'
    ];
    
    const existingResistanceColumns = resistanceColumns.filter(col => availableColumns.includes(col));
    console.log('Existing resistance columns:', existingResistanceColumns);
    
    // Build dynamic select query with only existing columns
    const selectColumns = ['ORGANISM', 'YEAR_SPEC', ...existingResistanceColumns];
    
    // Build base query to get raw AMR data
    let query = supabase
      .from('AMR_HH')
      .select(selectColumns.join(','));
    
    const appliedFilters = [];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
        appliedFilters.push([key, value]);
      }
    });
    
    // Filter out null ORGANISM values
    query = query.not('ORGANISM', 'is', null);
    
    console.log('Executing raw AMR data query...');
    const { data, error } = await query;
    
    if (error) {
      console.error('Error fetching raw AMR data:', error);
      throw new Error(`Failed to fetch raw AMR data: ${error.message}`);
    }
    
    console.log(`Retrieved ${data?.length || 0} raw AMR records`);
    
    const result = {
      success: true,
      data: data || [],
      totalRecords: data?.length || 0,
      appliedFilters,
      availableColumns: existingResistanceColumns,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString(),
      note: 'Raw AMR_HH data for custom resistance calculations'
    };
    
    return c.json(result);
    
  } catch (error) {
    console.error('Error in AMR raw data endpoint:', error);
    return c.json({
      success: false,
      data: [],
      error: `Failed to fetch raw AMR data: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// AMR Age Distribution endpoint
app.get("/make-server-2267887d/amr-age-distribution", async (c) => {
  try {
    console.log('AMR age distribution endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get age distribution from AGE_CAT column
    let query = supabase
      .from('AMR_HH')
      .select('AGE_CAT', { count: 'exact' })
      .not('AGE_CAT', 'is', null); // Filter out null age categories
    
    // Apply dynamic filters if any
    const allowedFilterColumns = [
      'SEX', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: ageRecords, count: totalRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for age distribution:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total records with age data: ${totalRecords}`);
    console.log('Sample age records:', ageRecords?.slice(0, 5));
    
    // Count occurrences of each age category
    const ageCounts = {};
    if (ageRecords && ageRecords.length > 0) {
      ageRecords.forEach(record => {
        const ageCategory = record.AGE_CAT;
        if (ageCategory && typeof ageCategory === 'string') {
          ageCounts[ageCategory] = (ageCounts[ageCategory] || 0) + 1;
        }
      });
    }
    
    // Calculate percentages and create ranked categories
    const ageDistribution = Object.entries(ageCounts)
      .map(([ageGroup, count]) => ({
        ageGroup: ageGroup,
        count: count,
        percentage: totalRecords > 0 ? (count / totalRecords) * 100 : 0
      }))
      .sort((a, b) => b.percentage - a.percentage); // Sort by percentage descending
    
    // Add rankings
    const rankedCategories = ageDistribution.map((item, index) => ({
      rank: index + 1,
      group: item.ageGroup,
      count: item.count,
      rate: parseFloat(item.percentage.toFixed(1))
    }));
    
    console.log('Age distribution calculation results:', {
      totalRecords: totalRecords || 0,
      uniqueAgeGroups: Object.keys(ageCounts).length,
      topAgeGroup: rankedCategories[0]?.group || 'None',
      ageDistribution: rankedCategories.slice(0, 5)
    });
    
    const responseData = {
      success: true,
      totalRecords: totalRecords || 0,
      totalAgeGroups: Object.keys(ageCounts).length,
      rankedCategories: rankedCategories,
      ageDistribution: ageDistribution,
      calculation: {
        description: 'Distribution of antimicrobial resistance isolates by age category',
        method: 'COUNT(isolates) grouped by AGE_CAT',
        source_column: 'AGE_CAT',
        total_records: totalRecords || 0
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning age distribution data:', responseData);
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating age distribution from AMR_HH:', error);
    return c.json({ 
      success: false,
      error: `Failed to calculate age distribution: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Individual resistance endpoints for Priority Bars component
// Vancomycin-resistant Enterococci: (ORGANISM === ent OR ORGANISM === efa OR ORGANISM === efm AND VAN_ND30 === R)/(ORGANISM === ent OR ORGANISM === efa OR ORGANISM === efm) * 100
app.get("/make-server-2267887d/amr-enterococci-vancomycin-resistance", async (c) => {
  try {
    console.log('Vancomycin-resistant Enterococci endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check if AMR_HH table exists
    const { data: tableExists } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (!tableExists) {
      throw new Error('AMR_HH table not accessible');
    }
    
    // Define allowed filter columns for AMR_HH
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 
      'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 
      'YEAR_SPEC', 'YEAR_REP'
    ];
    
    // Build query for Enterococci species with filters
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, VAN_ND30')
      .in('ORGANISM', ['ent', 'efa', 'efm']); // Enterococcus species
    
    // Apply filters
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: entData, error: entError } = await query;
    
    if (entError) {
      console.error('Error fetching Enterococci data:', entError);
      throw new Error(`Failed to query Enterococci data: ${entError.message}`);
    }
    
    console.log(`Found ${entData?.length || 0} total Enterococci records`);
    
    if (!entData || entData.length === 0) {
      return c.json({
        success: true,
        resistanceRate: 0,
        resistantCount: 0,
        totalTested: 0,
        message: 'No Enterococci data found',
        dataSource: 'AMR_HH',
        timestamp: new Date().toISOString()
      });
    }
    
    // IMPORTANT: Only count records with valid S/I/R susceptibility data (matching Priority Bars validation)
    const validEntData = entData.filter(record => 
      record.VAN_ND30 && ['S', 'I', 'R'].includes(String(record.VAN_ND30).toUpperCase())
    );
    
    const totalTested = validEntData.length;
    const resistantCount = validEntData.filter(record => 
      String(record.VAN_ND30 || '').toUpperCase() === 'R'
    ).length;
    
    const resistanceRate = totalTested > 0 ? 
      Math.round((resistantCount / totalTested) * 1000) / 10 : 0;
    
    console.log(`Vancomycin-R Enterococci calculation: ${resistantCount}/${totalTested} = ${resistanceRate}%`);
    
    return c.json({
      success: true,
      resistanceRate,
      resistantCount,
      totalTested,
      calculation: 'Only valid S/I/R susceptibility data included in denominator',
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error calculating vancomycin-resistant Enterococci:', error);
    return c.json({ 
      success: false,
      error: `Failed to calculate vancomycin resistance: ${error.message}`,
      resistanceRate: 0,
      resistantCount: 0,
      totalTested: 0,
      dataSource: 'error'
    }, 500);
  }
});

// K. pneumoniae vs Carbapenems by year endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-carbapenems-by-year", async (c) => {
  try {
    console.log('K. pneumoniae Carbapenems by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        MEM_ND10,
        ETP_ND10
      `)
      .eq('ORGANISM', 'kpn'); // K. pneumoniae organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for carbapenem resistance (K. pneumoniae - using available columns)
      const memResult = record.MEM_ND10;
      const etpResult = record.ETP_ND10;
      
      if (memResult || etpResult) {
        yearData[year].total_tested++;
        if (memResult === 'R' || etpResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in K. pneumoniae carbapenems by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch K. pneumoniae carbapenems trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// K. pneumoniae vs Fluoroquinolones by year endpoint
app.get("/make-server-2267887d/amr-kpneumoniae-fluoroquinolones-by-year", async (c) => {
  try {
    console.log('K. pneumoniae Fluoroquinolones by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        CIP_ND5,
        LVX_ND5
      `)
      .eq('ORGANISM', 'kpn'); // K. pneumoniae organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for fluoroquinolone resistance
      const cipResult = record.CIP_ND5;
      const lvxResult = record.LVX_ND5;
      
      if (cipResult || lvxResult) {
        yearData[year].total_tested++;
        if (cipResult === 'R' || lvxResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in K. pneumoniae fluoroquinolones by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch K. pneumoniae fluoroquinolones trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// P. aeruginosa vs Carbapenems by year endpoint
app.get("/make-server-2267887d/amr-paeruginosa-carbapenems-by-year", async (c) => {
  try {
    console.log('P. aeruginosa Carbapenems by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        MEM_ND10,
        ETP_ND10
      `)
      .eq('ORGANISM', 'pae'); // P. aeruginosa organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for carbapenem resistance (P. aeruginosa - using available columns)
      const memResult = record.MEM_ND10;
      const etpResult = record.ETP_ND10;
      
      if (memResult || etpResult) {
        yearData[year].total_tested++;
        if (memResult === 'R' || etpResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in P. aeruginosa carbapenems by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch P. aeruginosa carbapenems trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// S. aureus vs Methicillin by year endpoint
app.get("/make-server-2267887d/amr-saureus-methicillin-by-year", async (c) => {
  try {
    console.log('S. aureus Methicillin by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        FOX_ND30
      `)
      .eq('ORGANISM', 'sau'); // S. aureus organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for methicillin resistance (MRSA) using cefoxitin disc (FOX_ND30)
      const foxResult = record.FOX_ND30;
      
      if (foxResult) {
        yearData[year].total_tested++;
        if (foxResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in S. aureus methicillin by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch S. aureus methicillin trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// S. pneumoniae vs 3G Cephalosporins by year endpoint
app.get("/make-server-2267887d/amr-spneumoniae-3gcephalosporins-by-year", async (c) => {
  try {
    console.log('S. pneumoniae 3G Cephalosporins by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        CAZ_ND30,
        CRO_ND30,
        CTX_ND30
      `)
      .eq('ORGANISM', 'spn'); // S. pneumoniae organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for 3GC resistance
      const cazResult = record.CAZ_ND30;
      const croResult = record.CRO_ND30;
      const ctxResult = record.CTX_ND30;
      
      if (cazResult || croResult || ctxResult) {
        yearData[year].total_tested++;
        if (cazResult === 'R' || croResult === 'R' || ctxResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in S. pneumoniae 3GC by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch S. pneumoniae 3GC trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// S. pneumoniae vs Penicillin by year endpoint
app.get("/make-server-2267887d/amr-spneumoniae-penicillin-by-year", async (c) => {
  try {
    console.log('S. pneumoniae Penicillin by year endpoint called');
    const filters = c.req.query();
    
    let query = supabase
      .from('AMR_HH')
      .select(`
        YEAR_SPEC,
        ORGANISM,
        PEN_ND10,
        AMP_ND10,
        AMC_ND20
      `)
      .eq('ORGANISM', 'spn'); // S. pneumoniae organism code
    
    // Apply filters
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_REP'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        query = query.eq(key, value);
      }
    });
    
    const { data, error } = await query;
    
    if (error) {
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    // Group by year and calculate resistance percentages
    const yearData = {};
    data?.forEach(record => {
      const year = record.YEAR_SPEC;
      if (!year) return;
      
      if (!yearData[year]) {
        yearData[year] = { total_tested: 0, resistant_count: 0 };
      }
      
      // Check for penicillin resistance (using correct column name)
      const penResult = record.PEN_ND10;
      const ampResult = record.AMP_ND10;
      const amcResult = record.AMC_ND20;
      
      if (penResult || ampResult || amcResult) {
        yearData[year].total_tested++;
        if (penResult === 'R' || ampResult === 'R' || amcResult === 'R') {
          yearData[year].resistant_count++;
        }
      }
    });
    
    // Convert to sparkline format with current resistance calculation
    const yearDataArray = Object.entries(yearData)
      .map(([year, data]) => ({
        year: parseInt(year),
        resistance: data.total_tested > 0 ? (data.resistant_count / data.total_tested) * 100 : 0,
        total_tested: data.total_tested,
        resistant_count: data.resistant_count
      }))
      .filter(item => item.total_tested > 0)
      .sort((a, b) => a.year - b.year);
    
    // Calculate current resistance (most recent year)
    const currentResistance = yearDataArray.length > 0 ? 
      yearDataArray[yearDataArray.length - 1].resistance : 0;
    
    return c.json({
      success: true,
      currentResistance: parseFloat(currentResistance.toFixed(1)),
      yearData: yearDataArray,
      total_records: data?.length || 0,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error in S. pneumoniae penicillin by-year endpoint:', error);
    return c.json({ 
      error: `Failed to fetch S. pneumoniae penicillin trend: ${error.message}`,
      success: false,
      currentResistance: 0,
      yearData: []
    }, 500);
  }
});

// AMR Available Antibiotics endpoint - gets antibiotics with valid S/I/R data for a specific organism
app.get("/make-server-2267887d/amr-available-antibiotics", async (c) => {
  try {
    const organism = c.req.query('organism');
    
    console.log('AMR Available Antibiotics endpoint called with organism:', organism);
    
    if (!organism) {
      return c.json({ 
        success: false,
        error: 'Organism parameter is required'
      }, 400);
    }
    
    // Get all antibiotic columns from AMR_HH table structure
    const antibioticColumns = [
      'AMC_ND20', 'AMK_ND30', 'AMP_ND10', 'AMX_ND30', 'AZM_ND15', 'CAZ_ND30', 
      'CHL_ND30', 'CIP_ND5', 'CLI_ND2', 'CRO_ND30', 'CTX_ND30', 'CXM_ND30', 
      'ERY_ND15', 'ETP_ND10', 'FOX_ND30', 'GEN_ND10', 'LVX_ND5', 'MEM_ND10', 
      'OXA_ND1', 'PNV_ND10', 'SXT_ND1_2', 'TCY_ND30', 'TGC_ND15', 'TZP_ND100', 
      'CLO_ND5', 'FEP_ND30', 'FLC_ND', 'LEX_ND30', 'LIN_ND4', 'LNZ_ND30', 
      'MNO_ND30', 'NAL_ND30', 'PEN_ND10', 'RIF_ND5', 'VAN_ND30'
    ];
    
    console.log(`Checking ${antibioticColumns.length} antibiotic columns for organism: ${organism}`);
    
    const availableAntibiotics = [];
    
    // Check each antibiotic column for valid S/I/R data for this organism
    for (const antibiotic of antibioticColumns) {
      try {
        const { data, error } = await supabase
          .from('AMR_HH')
          .select(`${antibiotic}`, { count: 'exact' })
          .eq('ORGANISM', organism)
          .in(antibiotic, ['S', 'I', 'R']); // Only count valid S/I/R responses
        
        if (!error && data && data.length > 0) {
          availableAntibiotics.push({
            value: antibiotic,
            label: antibiotic,
            count: data.length
          });
          console.log(`${antibiotic}: ${data.length} valid S/I/R records for ${organism}`);
        }
      } catch (colError) {
        console.warn(`Error checking column ${antibiotic}:`, colError);
        // Continue with other columns
      }
    }
    
    // Sort by count (descending) and then alphabetically
    availableAntibiotics.sort((a, b) => {
      if (b.count !== a.count) {
        return b.count - a.count; // Higher counts first
      }
      return a.value.localeCompare(b.value); // Alphabetical for same counts
    });
    
    console.log(`Found ${availableAntibiotics.length} antibiotics with valid data for ${organism}`);
    
    return c.json({
      success: true,
      data: {
        organism,
        antibiotics: availableAntibiotics,
        totalAntibiotics: availableAntibiotics.length
      },
      metadata: {
        totalColumnsChecked: antibioticColumns.length,
        timestamp: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Error fetching available antibiotics:', error);
    return c.json({ 
      success: false,
      error: `Failed to fetch available antibiotics: ${error.message}`
    }, 500);
  }
});

// AMR Available Organisms endpoint - gets all organisms with S/I/R data
app.get("/make-server-2267887d/amr-available-organisms", async (c) => {
  try {
    console.log('AMR Available Organisms endpoint called');
    
    const { data: organisms, error } = await supabase
      .from('AMR_HH')
      .select('ORGANISM', { count: 'exact' })
      .not('ORGANISM', 'is', null);
    
    if (error) {
      console.error('Supabase query error:', error);
      return c.json({ 
        success: false,
        error: `Database query failed: ${error.message}`
      }, 500);
    }
    
    // Count organisms and create formatted list
    const organismCounts = {};
    organisms.forEach(record => {
      const org = record.ORGANISM;
      if (org) {
        organismCounts[org] = (organismCounts[org] || 0) + 1;
      }
    });
    
    // Format organism names
    const formatOrganismName = (code) => {
      const organismMapping = {
        'eco': 'E. coli',
        'kpn': 'K. pneumoniae', 
        'pae': 'P. aeruginosa',
        'sau': 'S. aureus',
        'spn': 'S. pneumoniae',
        'efm': 'E. faecium',
        'efa': 'E. faecalis',
        'ab-': 'Acinetobacter spp.',
        'abu': 'A. baumannii',
        'sal': 'Salmonella spp.',
        'stv': 'S. typhi',
        'shi': 'Shigella spp.',
        'ent': 'Enterobacter spp.',
        'cfr': 'C. freundii',
        'ser': 'S. marcescens',
        'pro': 'Proteus spp.',
        'mor': 'M. morganii',
        'cit': 'Citrobacter spp.',
        'ste': 'S. epidermidis',
        'sco': 'CoNS',
        'str': 'Streptococcus spp.',
        'spg': 'S. pyogenes',
        'sag': 'S. agalactiae',
        'enc': 'Enterococcus spp.'
      };
      
      return organismMapping[code?.toLowerCase()] || code;
    };
    
    const availableOrganisms = Object.entries(organismCounts)
      .map(([organism, count]) => ({
        value: organism,
        label: formatOrganismName(organism),
        count: count
      }))
      .sort((a, b) => b.count - a.count); // Sort by count descending
    
    console.log(`Found ${availableOrganisms.length} organisms with data`);
    
    return c.json({
      success: true,
      data: {
        organisms: availableOrganisms,
        totalOrganisms: availableOrganisms.length
      },
      metadata: {
        totalRecords: organisms.length,
        timestamp: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Error fetching available organisms:', error);
    return c.json({ 
      success: false,
      error: `Failed to fetch available organisms: ${error.message}`
    }, 500);
  }
});

// AMR S/I/R Distribution endpoint - calculates S/I/R percentages for a specific organism-antibiotic pair with filter support
app.get("/make-server-2267887d/amr-sir-distribution", async (c) => {
  try {
    const organism = c.req.query('organism');
    const antibiotic = c.req.query('antibiotic');
    const queryParams = c.req.query();
    
    console.log('AMR S/I/R Distribution endpoint called with:', { organism, antibiotic });
    console.log('All query parameters:', queryParams);
    
    if (!organism || !antibiotic) {
      return c.json({ 
        success: false,
        error: 'Both organism and antibiotic parameters are required'
      }, 400);
    }
    
    // Build base query for AMR_HH table
    console.log(`Querying AMR_HH table for organism=${organism} and antibiotic column=${antibiotic}`);
    
    let query = supabase
      .from('AMR_HH')
      .select(`ORGANISM, ${antibiotic}, SEX, AGE_CAT, PAT_TYPE, WARD, INSTITUT, DEPARTMENT, WARD_TYPE, SPEC_TYPE, LOCAL_SPEC, YEAR_SPEC, YEAR_REP`)
      .eq('ORGANISM', organism)
      .not(antibiotic, 'is', null); // Exclude null values for the antibiotic
    
    // Apply dynamic filters (similar to other AMR endpoints)
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(queryParams).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    const { data: amrRecords, error } = await query;
    
    if (error) {
      console.error('Supabase query error:', error);
      return c.json({ 
        success: false,
        error: `Database query failed: ${error.message}`
      }, 500);
    }
    
    if (!amrRecords || amrRecords.length === 0) {
      console.log('No records found for the specified organism-antibiotic combination with applied filters');
      return c.json({ 
        success: false,
        error: 'No data found for the specified organism-antibiotic combination with applied filters'
      }, 404);
    }
    
    // Count S/I/R responses
    let susceptibleCount = 0;
    let intermediateCount = 0;
    let resistantCount = 0;
    
    amrRecords.forEach(record => {
      const response = record[antibiotic];
      if (response === 'S') {
        susceptibleCount++;
      } else if (response === 'I') {
        intermediateCount++;
      } else if (response === 'R') {
        resistantCount++;
      }
    });
    
    const totalValidResponses = susceptibleCount + intermediateCount + resistantCount;
    
    console.log('S/I/R Distribution results:', {
      organism,
      antibiotic,
      totalRecords: amrRecords.length,
      susceptibleCount,
      intermediateCount,
      resistantCount,
      totalValidResponses,
      filtersApplied: Object.keys(queryParams).filter(key => 
        allowedFilterColumns.includes(key) && queryParams[key] && queryParams[key] !== 'no_filters'
      )
    });
    
    const sirData = {
      success: true,
      data: {
        organism,
        antibiotic,
        susceptible: susceptibleCount,
        intermediate: intermediateCount,
        resistant: resistantCount,
        total: totalValidResponses,
        percentages: {
          susceptible: totalValidResponses > 0 ? (susceptibleCount / totalValidResponses * 100).toFixed(1) : '0.0',
          intermediate: totalValidResponses > 0 ? (intermediateCount / totalValidResponses * 100).toFixed(1) : '0.0',
          resistant: totalValidResponses > 0 ? (resistantCount / totalValidResponses * 100).toFixed(1) : '0.0'
        }
      },
      metadata: {
        totalRecordsQueried: amrRecords.length,
        validResponsesFound: totalValidResponses,
        nullValuesExcluded: amrRecords.length - totalValidResponses,
        filtersApplied: Object.keys(queryParams).filter(key => 
          allowedFilterColumns.includes(key) && queryParams[key] && queryParams[key] !== 'no_filters'
        ).length,
        timestamp: new Date().toISOString()
      }
    };
    
    console.log('Returning S/I/R data:', sirData);
    return c.json(sirData);
    
  } catch (error) {
    console.error('Error calculating S/I/R distribution:', error);
    return c.json({ 
      success: false,
      error: `Failed to calculate S/I/R distribution: ${error.message}`
    }, 500);
  }
});

// AMR Specimen Count endpoint - counts total specimens for organism with filter support
app.get("/make-server-2267887d/amr-specimen-count", async (c) => {
  try {
    const organism = c.req.query('organism');
    const queryParams = c.req.query();
    
    console.log('AMR Specimen Count endpoint called with:', { organism });
    console.log('All query parameters:', queryParams);
    
    if (!organism) {
      return c.json({ 
        success: false,
        error: 'Organism parameter is required'
      }, 400);
    }
    
    // Build base query for AMR_HH table - count all specimens for the organism
    console.log(`Counting specimens in AMR_HH table for organism=${organism}`);
    
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, SEX, AGE_CAT, PAT_TYPE, WARD, INSTITUT, DEPARTMENT, WARD_TYPE, SPEC_TYPE, LOCAL_SPEC, YEAR_SPEC, YEAR_REP', { count: 'exact' })
      .eq('ORGANISM', organism);
    
    // Apply dynamic filters (same as S/I/R endpoint)
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 
      'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'
    ];
    
    // Apply each filter parameter that matches allowed columns
    Object.entries(queryParams).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        // Handle different value types (boolean, string, etc.)
        if (value === 'true' || value === 'false') {
          query = query.eq(key, value === 'true');
        } else if (value === 'null') {
          query = query.is(key, null);
        } else {
          query = query.eq(key, value);
        }
      }
    });
    
    const { count: totalSpecimens, error } = await query;
    
    if (error) {
      console.error('Supabase query error:', error);
      return c.json({ 
        success: false,
        error: `Database query failed: ${error.message}`
      }, 500);
    }
    
    console.log('Specimen count results:', {
      organism,
      totalSpecimens,
      filtersApplied: Object.keys(queryParams).filter(key => 
        allowedFilterColumns.includes(key) && queryParams[key] && queryParams[key] !== 'no_filters'
      )
    });
    
    const specimenData = {
      success: true,
      data: {
        organism,
        totalSpecimens: totalSpecimens || 0
      },
      metadata: {
        filtersApplied: Object.keys(queryParams).filter(key => 
          allowedFilterColumns.includes(key) && queryParams[key] && queryParams[key] !== 'no_filters'
        ).length,
        timestamp: new Date().toISOString()
      }
    };
    
    console.log('Returning specimen count data:', specimenData);
    return c.json(specimenData);
    
  } catch (error) {
    console.error('Error calculating specimen count:', error);
    return c.json({ 
      success: false,
      error: `Failed to calculate specimen count: ${error.message}`
    }, 500);
  }
});

// AMR MDR calculation endpoint - Corrected methodology using patient admissions
app.get("/make-server-2267887d/amr-mdr-calculation", async (c) => {
  try {
    console.log('AMR MDR calculation endpoint called');
    
    // Check AMR_HH table availability
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Fetch all records with PATIENT_ID, SPEC_DATE, MDR_TF, and VALID_AST filter
    const { data: allRecords, error } = await supabase
      .from('AMR_HH')
      .select('PATIENT_ID, SPEC_DATE, MDR_TF, VALID_AST')
      .not('PATIENT_ID', 'is', null)
      .not('SPEC_DATE', 'is', null)
      .not('MDR_TF', 'is', null)
      .not('VALID_AST', 'is', null)
      .eq('VALID_AST', true);
    
    if (error) {
      console.error('Error fetching AMR_HH data for MDR calculation:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Fetched ${allRecords?.length || 0} records for MDR calculation (with VALID_AST = TRUE)`);
    
    if (!allRecords || allRecords.length === 0) {
      return c.json({
        success: true,
        mdrRate: 0,
        mdrCases: 0,
        totalAdmissions: 0,
        calculation: 'No valid data available',
        dataSource: 'AMR_HH'
      });
    }
    
    // Group records by PATIENT_ID and find first specimen (earliest SPEC_DATE) for each patient
    const patientFirstSpecimens = new Map();
    
    allRecords.forEach(record => {
      const patientId = record.PATIENT_ID;
      const specDate = new Date(record.SPEC_DATE);
      const mdrTf = record.MDR_TF;
      
      if (!patientFirstSpecimens.has(patientId)) {
        // First record for this patient
        patientFirstSpecimens.set(patientId, {
          patientId,
          firstSpecDate: specDate,
          mdrTf
        });
      } else {
        // Check if this specimen is earlier than the current first specimen
        const existing = patientFirstSpecimens.get(patientId);
        if (specDate < existing.firstSpecDate) {
          patientFirstSpecimens.set(patientId, {
            patientId,
            firstSpecDate: specDate,
            mdrTf
          });
        }
      }
    });
    
    // Convert to array of first specimens (represents admissions)
    const firstSpecimens = Array.from(patientFirstSpecimens.values());
    
    console.log(`Deduplicated to ${firstSpecimens.length} unique patient admissions (VALID_AST = TRUE)`);
    
    // Count MDR cases (where MDR_TF = true) in first specimens only
    const mdrCases = firstSpecimens.filter(specimen => 
      specimen.mdrTf === true || specimen.mdrTf === 'true' || 
      String(specimen.mdrTf).toLowerCase() === 'true'
    ).length;
    
    const totalAdmissions = firstSpecimens.length;
    
    console.log(`MDR calculation: ${mdrCases} MDR cases out of ${totalAdmissions} admissions`);
    
    // Calculate MDR rate per 1000 admissions
    const mdrRate = totalAdmissions > 0 ? (mdrCases / totalAdmissions) * 1000 : 0;
    
    console.log(`MDR rate: ${mdrRate.toFixed(1)} per 1000 admissions`);
    
    return c.json({
      success: true,
      mdrRate: Math.round(mdrRate * 10) / 10, // Round to 1 decimal place
      mdrCases,
      totalAdmissions,
      calculation: `(${mdrCases} MDR cases / ${totalAdmissions} admissions) * 1000`,
      methodology: 'Using first specimen per patient with valid AST (VALID_AST = TRUE)',
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error calculating MDR rate:', error);
    return c.json({ 
      success: false,
      error: `Failed to calculate MDR rate: ${error.message}`,
      mdrRate: 0,
      mdrCases: 0,
      totalAdmissions: 0
    }, 500);
  }
});

// AMR MDR Bacteria percentage endpoint - Indicator organisms methodology
app.get("/make-server-2267887d/amr-mdr-bacteria", async (c) => {
  try {
    console.log('AMR MDR Bacteria percentage endpoint called');
    
    // Check AMR_HH table availability
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Fetch all records with ORGANISM and MDR_TF
    const { data: allRecords, error } = await supabase
      .from('AMR_HH')
      .select('ORGANISM, MDR_TF')
      .not('ORGANISM', 'is', null)
      .not('MDR_TF', 'is', null);
    
    if (error) {
      console.error('Error fetching AMR_HH data for MDR bacteria calculation:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Fetched ${allRecords?.length || 0} records for MDR bacteria calculation`);
    
    if (!allRecords || allRecords.length === 0) {
      return c.json({
        success: true,
        mdrPercentage: 0,
        mdrCases: 0,
        totalIndicatorOrganisms: 0,
        calculation: 'No valid data available',
        dataSource: 'AMR_HH'
      });
    }
    
    // Define indicator organisms
    const indicatorOrganisms = ['sau', 'eco', 'spn', 'kpn', 'ent', 'efm', 'efa'];
    
    // Filter records to only include indicator organisms
    const indicatorRecords = allRecords.filter(record => 
      indicatorOrganisms.includes(record.ORGANISM)
    );
    
    console.log(`Filtered to ${indicatorRecords.length} indicator organism records`);
    
    if (indicatorRecords.length === 0) {
      return c.json({
        success: true,
        mdrPercentage: 0,
        mdrCases: 0,
        totalIndicatorOrganisms: 0,
        calculation: 'No indicator organisms found',
        dataSource: 'AMR_HH'
      });
    }
    
    // Count MDR cases (where MDR_TF = true) among indicator organisms
    const mdrCases = indicatorRecords.filter(record => 
      record.MDR_TF === true || record.MDR_TF === 'true' || 
      String(record.MDR_TF).toLowerCase() === 'true'
    ).length;
    
    const totalIndicatorOrganisms = indicatorRecords.length;
    
    console.log(`MDR bacteria calculation: ${mdrCases} MDR cases out of ${totalIndicatorOrganisms} indicator organisms`);
    
    // Calculate MDR percentage
    const mdrPercentage = totalIndicatorOrganisms > 0 ? (mdrCases / totalIndicatorOrganisms) * 100 : 0;
    
    console.log(`MDR bacteria percentage: ${mdrPercentage.toFixed(1)}%`);
    
    // Debug: Show breakdown by organism
    const organismBreakdown = {};
    indicatorOrganisms.forEach(org => {
      const orgRecords = indicatorRecords.filter(r => r.ORGANISM === org);
      const orgMdr = orgRecords.filter(r => 
        r.MDR_TF === true || r.MDR_TF === 'true' || 
        String(r.MDR_TF).toLowerCase() === 'true'
      ).length;
      if (orgRecords.length > 0) {
        organismBreakdown[org] = {
          total: orgRecords.length,
          mdr: orgMdr,
          percentage: orgRecords.length > 0 ? (orgMdr / orgRecords.length * 100).toFixed(1) : '0.0'
        };
      }
    });
    
    console.log('MDR bacteria organism breakdown:', organismBreakdown);
    
    return c.json({
      success: true,
      mdrPercentage: Math.round(mdrPercentage * 10) / 10, // Round to 1 decimal place
      mdrCases,
      totalIndicatorOrganisms,
      calculation: `(${mdrCases} MDR cases / ${totalIndicatorOrganisms} indicator organisms) × 100`,
      methodology: 'Percentage of indicator bacteria isolates (sau, eco, spn, kpn, ent, efm, efa) with MDR_TF = TRUE',
      indicatorOrganisms,
      organismBreakdown,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Error calculating MDR bacteria percentage:', error);
    return c.json({ 
      success: false,
      error: `Failed to calculate MDR bacteria percentage: ${error.message}`,
      mdrPercentage: 0,
      mdrCases: 0,
      totalIndicatorOrganisms: 0
    }, 500);
  }
});

// MRSA Bloodstream Infections calculation endpoint
app.get("/make-server-2267887d/mrsa-bloodstream-infections", async (c) => {
  try {
    console.log('MRSA Bloodstream Infections calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get S. aureus bloodstream isolates
    // (ORGANISM = 'sau' AND SPEC_TYPE = 'bl' or 'blood')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, SPEC_TYPE, FOX_ND30', { count: 'exact' })
      .eq('ORGANISM', 'sau') // S. aureus
      .in('SPEC_TYPE', ['bl', 'blood']); // Bloodstream specimens
    
    // Apply dynamic filters if any
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: sauBloodRecords, count: totalSauBloodRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for S. aureus bloodstream infections:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total S. aureus bloodstream isolates (ORGANISM='sau' AND SPEC_TYPE='bl'/'blood'):`, totalSauBloodRecords);
    console.log('Sample S. aureus blood records:', sauBloodRecords?.slice(0, 3));
    
    // Calculate MRSA resistance (FOX_ND30 = 'R')
    let mrsaCount = 0;
    
    if (sauBloodRecords && sauBloodRecords.length > 0) {
      sauBloodRecords.forEach(record => {
        const foxResult = record.FOX_ND30;
        if (foxResult && foxResult.toString().toUpperCase() === 'R') {
          mrsaCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const mrsaRate = totalSauBloodRecords > 0 ? 
      (mrsaCount / totalSauBloodRecords) * 100 : 0;
    
    console.log('MRSA bloodstream infection calculation results:', {
      totalSauBloodRecords: totalSauBloodRecords || 0,
      mrsaCount,
      mrsaRate: mrsaRate.toFixed(1)
    });
    
    const mrsaData = {
      organism: 'Staphylococcus aureus',
      infection_type: 'Bloodstream Infections',
      antibiotic: 'Methicillin (FOX_ND30)',
      formula: 'MRSA_BLOODSTREAM_INFECTIONS',
      totalTested: totalSauBloodRecords || 0,
      resistantCount: mrsaCount,
      resistanceRate: parseFloat(mrsaRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='sau' AND SPEC_TYPE IN ('bl','blood') AND FOX_ND30='R')`,
        denominator: `COUNT(ORGANISM='sau' AND SPEC_TYPE IN ('bl','blood'))`,
        description: 'Proportion of patients with bloodstream infections due to methicillin-resistant S. aureus',
        antibiotic_tested: 'FOX_ND30 (Cefoxitin - surrogate for methicillin resistance)'
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning MRSA bloodstream infection data:', mrsaData);
    return c.json(mrsaData);
    
  } catch (error) {
    console.error('Error calculating MRSA bloodstream infections from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate MRSA bloodstream infections: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// E. coli 3GC Resistance Bloodstream Infections calculation endpoint
app.get("/make-server-2267887d/ecoli-3gc-bloodstream-infections", async (c) => {
  try {
    console.log('E. coli 3GC Resistance Bloodstream Infections calculation endpoint called');
    const filters = c.req.query();
    console.log('Query filters:', filters);
    
    // Check AMR_HH table availability
    console.log('Checking AMR_HH table availability...');
    
    const { data: existingDataAMR, error: checkErrorAMR } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (checkErrorAMR) {
      console.error('AMR_HH table not accessible:', checkErrorAMR);
      throw new Error(`AMR_HH table not found: ${checkErrorAMR.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // Build query to get E. coli bloodstream isolates
    // (ORGANISM = 'eco' AND SPEC_TYPE = 'bl' or 'blood')
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, SPEC_TYPE, CTX_ND30, CAZ_ND30, CRO_ND30', { count: 'exact' })
      .eq('ORGANISM', 'eco') // E. coli
      .in('SPEC_TYPE', ['bl', 'blood']); // Bloodstream specimens
    
    // Apply dynamic filters if any
    const allowedFilterColumns = [
      'INSTITUT', 'SPECIMEN', 'DEPT', 'WARD', 'AGE', 'SEX', 'YEAR', 'MONTH'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${key} = ${value}`);
        query = query.eq(key, value);
      }
    });
    
    const { data: ecoBloodRecords, count: totalEcoBloodRecords, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for E. coli bloodstream infections:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`Total E. coli bloodstream isolates (ORGANISM='eco' AND SPEC_TYPE='bl'/'blood'):`, totalEcoBloodRecords);
    console.log('Sample E. coli blood records:', ecoBloodRecords?.slice(0, 3));
    
    // Calculate 3GC resistance (any of CTX_ND30, CAZ_ND30, CRO_ND30 = 'R')
    let resistant3gcCount = 0;
    
    if (ecoBloodRecords && ecoBloodRecords.length > 0) {
      ecoBloodRecords.forEach(record => {
        const ctxResult = record.CTX_ND30?.toString().toUpperCase();
        const cazResult = record.CAZ_ND30?.toString().toUpperCase();
        const croResult = record.CRO_ND30?.toString().toUpperCase();
        
        if (ctxResult === 'R' || cazResult === 'R' || croResult === 'R') {
          resistant3gcCount++;
        }
      });
    }
    
    // Calculate resistance percentage
    const resistant3gcRate = totalEcoBloodRecords > 0 ? 
      (resistant3gcCount / totalEcoBloodRecords) * 100 : 0;
    
    console.log('E. coli 3GC resistance bloodstream infection calculation results:', {
      totalEcoBloodRecords: totalEcoBloodRecords || 0,
      resistant3gcCount,
      resistant3gcRate: resistant3gcRate.toFixed(1)
    });
    
    const ecoData = {
      organism: 'Escherichia coli',
      infection_type: 'Bloodstream Infections',
      antibiotic: 'Third-generation Cephalosporins',
      formula: 'ECOLI_3GC_BLOODSTREAM_INFECTIONS',
      totalTested: totalEcoBloodRecords || 0,
      resistantCount: resistant3gcCount,
      resistanceRate: parseFloat(resistant3gcRate.toFixed(1)),
      calculation: {
        numerator: `COUNT(ORGANISM='eco' AND SPEC_TYPE IN ('bl','blood') AND (CTX_ND30='R' OR CAZ_ND30='R' OR CRO_ND30='R'))`,
        denominator: `COUNT(ORGANISM='eco' AND SPEC_TYPE IN ('bl','blood'))`,
        description: 'Proportion of patients with bloodstream infections due to E. coli resistant to third generation cephalosporins',
        antibiotics_tested: ['CTX_ND30 (Cefotaxime)', 'CAZ_ND30 (Ceftazidime)', 'CRO_ND30 (Ceftriaxone)']
      },
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString()
    };
    
    console.log('Returning E. coli 3GC resistance bloodstream infection data:', ecoData);
    return c.json(ecoData);
    
  } catch (error) {
    console.error('Error calculating E. coli 3GC resistance bloodstream infections from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate E. coli 3GC resistance bloodstream infections: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Endpoint to get AMR S/I/R distribution for all antibiotics
app.get("/make-server-2267887d/amr-antibiotic-profiles", async (c) => {
  try {
    console.log('=== AMR Antibiotic Profiles Endpoint Called ===');
    console.log('Request URL:', c.req.url);
    
    const filters = c.req.query();
    console.log('Query parameters received:', filters);
    
    // List of all antibiotic columns in AMR_HH table
    const antibioticColumns = [
      'AMC_ND20', 'AMK_ND30', 'AMP_ND10', 'AMX_ND30', 'AZM_ND15', 'CAZ_ND30',
      'CHL_ND30', 'CIP_ND5', 'CLI_ND2', 'CRO_ND30', 'CTX_ND30', 'CXM_ND30',
      'ERY_ND15', 'ETP_ND10', 'FOX_ND30', 'GEN_ND10', 'LVX_ND5', 'MEM_ND10',
      'OXA_ND1', 'PNV_ND10', 'SXT_ND1_2', 'TCY_ND30', 'TGC_ND15', 'TZP_ND100',
      'CLO_ND5', 'FEP_ND30', 'FLC_ND', 'LEX_ND30', 'LIN_ND4', 'LNZ_ND30',
      'MNO_ND30', 'NAL_ND30', 'PEN_ND10', 'RIF_ND5', 'VAN_ND30'
    ];
    
    // Base query to get all antibiotic data (no limit for surveillance accuracy)
    let query = supabase
      .from('AMR_HH')
      .select(antibioticColumns.join(', '));
    
    // Apply dynamic filters to AMR_HH table - use actual AMR_HH column names
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 
      'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP', 'ORGANISM', 'SPECIMEN',
      'SPECIES'
    ];
    
    // Apply each filter parameter that matches allowed columns
    let filtersApplied = 0;
    Object.entries(filters).forEach(([key, value]) => {
      if (allowedFilterColumns.includes(key) && value && value !== 'no_filters' && value !== 'all') {
        console.log(`✓ APPLYING FILTER: ${key} = ${value}`);
        query = query.eq(key, value);
        filtersApplied++;
      } else if (value && value !== 'no_filters' && value !== 'all') {
        console.log(`✗ FILTER IGNORED (not in allowed list): ${key} = ${value}`);
      }
    });
    console.log(`Total filters applied: ${filtersApplied}`);
    
    // Get total count before applying filters for comparison
    const { count: totalCount } = await supabase
      .from('AMR_HH')
      .select('*', { count: 'exact', head: true });
    
    const { data, error } = await query;
    
    if (error) {
      console.error('Error querying AMR_HH data for antibiotic profiles:', error);
      throw new Error(`Failed to query AMR_HH table: ${error.message}`);
    }
    
    console.log(`FILTER RESULTS: ${data?.length || 0} records (filtered) vs ${totalCount || 0} total records`);
    
    // Process data for each antibiotic with timeout protection
    const startTime = Date.now();
    const antibioticProfiles = [];
    
    for (let i = 0; i < antibioticColumns.length; i++) {
      const antibiotic = antibioticColumns[i];
      
      // Check for timeout (max 20 seconds processing time)
      if (Date.now() - startTime > 20000) {
        console.warn(`Processing timeout reached after ${i} antibiotics`);
        break;
      }
      
      let susceptibleCount = 0;
      let intermediateCount = 0;
      let resistantCount = 0;
      let totalTested = 0;
      
      if (data && data.length > 0) {
        for (const record of data) {
          const result = record[antibiotic]?.toString().toUpperCase();
          if (result && ['S', 'I', 'R'].includes(result)) {
            totalTested++;
            if (result === 'S') susceptibleCount++;
            else if (result === 'I') intermediateCount++;
            else if (result === 'R') resistantCount++;
          }
        }
      }
      
      // Only include antibiotics with data
      if (totalTested > 0) {
        // Calculate percentages
        const susceptibleRate = (susceptibleCount / totalTested) * 100;
        const intermediateRate = (intermediateCount / totalTested) * 100;
        const resistantRate = (resistantCount / totalTested) * 100;
        
        // Extract antibiotic name (remove _ND* suffix for display)
        const antibioticName = antibiotic.replace(/_ND.*$/, '');
        
        antibioticProfiles.push({
          antibiotic: antibioticName,
          antibioticCode: antibiotic,
          totalTested,
          susceptible: {
            count: susceptibleCount,
            percentage: parseFloat(susceptibleRate.toFixed(1))
          },
          intermediate: {
            count: intermediateCount,
            percentage: parseFloat(intermediateRate.toFixed(1))
          },
          resistant: {
            count: resistantCount,
            percentage: parseFloat(resistantRate.toFixed(1))
          }
        });
      }
    }
      
    console.log(`Processed ${antibioticProfiles.length} antibiotics with data`);
    
    console.log('Sample profiles:', antibioticProfiles.slice(0, 3));
    
    const responseData = {
      profiles: antibioticProfiles,
      totalAntibiotics: antibioticProfiles.length,
      dataSource: 'real_supabase_table',
      tableName: 'AMR_HH',
      timestamp: new Date().toISOString(),
      filtersApplied: Object.entries(filters)
        .filter(([key, value]) => allowedFilterColumns.includes(key) && value && value !== 'no_filters' && value !== 'all')
        .reduce((acc, [key, value]) => ({ ...acc, [key]: value }), {})
    };
    
    console.log('Returning AMR antibiotic profiles data');
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error calculating AMR antibiotic profiles from AMR_HH:', error);
    return c.json({ 
      error: `Failed to calculate AMR antibiotic profiles: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// Endpoint for distribution analysis of AMR_HH columns
app.get("/make-server-2267887d/amr-distribution-analysis", async (c) => {
  try {
    console.log('=== AMR Distribution Analysis Endpoint Called ===');
    
    const column = c.req.query('column');
    const filters = c.req.query();
    console.log('Column requested:', column);
    console.log('All query parameters:', filters);
    
    if (!column) {
      return c.json({ error: 'Column parameter is required' }, 400);
    }
    
    // List of allowed columns for distribution analysis
    const allowedColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 
      'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP', 'ORGANISM', 'SPECIMEN',
      'SPECIES'
    ];
    
    if (!allowedColumns.includes(column)) {
      return c.json({ 
        error: `Invalid column. Allowed columns: ${allowedColumns.join(', ')}` 
      }, 400);
    }
    
    // Build filtered query for total count
    let totalCountQuery = supabase
      .from('AMR_HH')
      .select('*', { count: 'exact', head: true });
    
    // Apply filters for total count (excluding the 'column' parameter)
    const allowedFilterColumns = [
      'SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE',
      'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP', 'ORGANISM', 'SPECIMEN',
      'SPECIES'
    ];
    
    Object.entries(filters).forEach(([key, value]) => {
      const upperKey = key.toUpperCase();
      if (allowedFilterColumns.includes(upperKey) && value && value !== 'column' && key !== 'column') {
        console.log(`Applying filter for total count: ${upperKey} = ${value}`);
        if (value === 'true' || value === 'false') {
          totalCountQuery = totalCountQuery.eq(upperKey, value === 'true');
        } else if (value === 'null') {
          totalCountQuery = totalCountQuery.is(upperKey, null);
        } else {
          totalCountQuery = totalCountQuery.eq(upperKey, value);
        }
      }
    });
    
    const { count: totalCount, error: countError } = await totalCountQuery;
    
    if (countError) {
      console.error('Error getting filtered total count:', countError);
      throw new Error(`Failed to get filtered total count: ${countError.message}`);
    }
    
    console.log(`Filtered total count: ${totalCount}`);
    
    // Build filtered query for distribution data
    let dataQuery = supabase
      .from('AMR_HH')
      .select(column)
      .not(column, 'is', null);
    
    // Apply the same filters for distribution data
    Object.entries(filters).forEach(([key, value]) => {
      const upperKey = key.toUpperCase();
      if (allowedFilterColumns.includes(upperKey) && value && value !== 'column' && key !== 'column') {
        console.log(`Applying filter for distribution data: ${upperKey} = ${value}`);
        if (value === 'true' || value === 'false') {
          dataQuery = dataQuery.eq(upperKey, value === 'true');
        } else if (value === 'null') {
          dataQuery = dataQuery.is(upperKey, null);
        } else {
          dataQuery = dataQuery.eq(upperKey, value);
        }
      }
    });
    
    const { data, error } = await dataQuery;
    
    if (error) {
      console.error(`Error fetching filtered ${column} distribution:`, error);
      throw new Error(`Failed to fetch filtered ${column} distribution: ${error.message}`);
    }
    
    console.log(`Fetched ${data?.length || 0} filtered records for ${column} distribution`);
    
    // Apply active filters count
    const activeFiltersCount = Object.entries(filters).filter(([key, value]) => 
      allowedFilterColumns.includes(key.toUpperCase()) && value && key !== 'column'
    ).length;
    
    console.log(`Active filters applied: ${activeFiltersCount}`);
    
    // Calculate distribution
    const distribution: Record<string, number> = {};
    
    if (data && data.length > 0) {
      data.forEach(record => {
        const value = record[column];
        if (value !== null && value !== undefined) {
          const key = String(value).trim();
          if (key) {
            distribution[key] = (distribution[key] || 0) + 1;
          }
        }
      });
    }
    
    // Convert to array and sort by count (descending)
    const distributionArray = Object.entries(distribution)
      .map(([category, count]) => ({
        category,
        count,
        percentage: ((count / (totalCount || 1)) * 100)
      }))
      .sort((a, b) => b.count - a.count);
    
    console.log(`Distribution for ${column} (${activeFiltersCount} filters applied):`, distributionArray.slice(0, 5));
    
    const responseData = {
      success: true,
      column,
      distribution: distributionArray,
      totalRecords: totalCount || 0,
      uniqueValues: distributionArray.length,
      dataSource: 'AMR_HH',
      timestamp: new Date().toISOString(),
      filtersApplied: activeFiltersCount,
      filterDetails: Object.entries(filters)
        .filter(([key, value]) => allowedFilterColumns.includes(key.toUpperCase()) && value && key !== 'column')
        .reduce((acc, [key, value]) => ({ ...acc, [key.toUpperCase()]: value }), {})
    };
    
    console.log(`Returning filtered distribution analysis for ${column}: ${distributionArray.length} unique values, ${totalCount} total records with ${activeFiltersCount} filters`);
    return c.json(responseData);
    
  } catch (error) {
    console.error('Error in distribution analysis:', error);
    return c.json({ 
      success: false,
      error: `Failed to analyze distribution: ${error.message}`,
      dataSource: 'error'
    }, 500);
  }
});

// MDR Incidence By Demographics endpoint - MDRO incidence by selectable demographics
app.get("/make-server-2267887d/mdr-incidence-demographics", async (c) => {
  try {
    console.log('=== MDR Incidence Demographics Endpoint Called ===');
    const url = new URL(c.req.url);
    const groupBy = url.searchParams.get('groupBy') || 'SEX';
    
    // Extract all other parameters as filters
    const filters = {};
    for (const [key, value] of url.searchParams.entries()) {
      if (key !== 'groupBy') {
        filters[key] = decodeURIComponent(value);
      }
    }
    
    console.log('Group by:', groupBy);
    console.log('Applied filters:', filters);
    
    // Validate groupBy parameter
    const allowedGroupBy = ['SEX', 'AGE_CAT', 'INSTITUT', 'WARD', 'WARD_TYPE', 'PAT_TYPE', 'SPEC_TYPE', 'YEAR_SPEC'];
    if (!allowedGroupBy.includes(groupBy)) {
      return c.json({
        success: false,
        error: `Invalid groupBy parameter. Allowed values: ${allowedGroupBy.join(', ')}`
      }, 400);
    }
    
    // Build base query for MDR data
    let query = supabase
      .from('AMR_HH')
      .select(`${groupBy}, MDR_TF, VALID_AST`)
      .not('MDR_TF', 'is', null)
      .not('VALID_AST', 'is', null)
      .not(groupBy, 'is', null);
    
    // Apply filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      const upperKey = key.toUpperCase();
      if (allowedFilterColumns.includes(upperKey) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${upperKey} = ${value}`);
        query = query.eq(upperKey, value);
      }
    });
    
    const { data: mdrRecords, error } = await query;
    
    if (error) {
      console.error('Supabase query error:', error);
      return c.json({
        success: false,
        error: `Database query failed: ${error.message}`
      }, 500);
    }
    
    if (!mdrRecords || mdrRecords.length === 0) {
      return c.json({
        success: false,
        error: 'No MDR records found with applied filters'
      }, 404);
    }
    
    // Group by demographic and calculate MDR incidence
    const demographicGroups = {};
    mdrRecords.forEach(record => {
      const group = record[groupBy];
      if (!demographicGroups[group]) {
        demographicGroups[group] = { total: 0, mdr: 0 };
      }
      
      demographicGroups[group].total++;
      if (record.MDR_TF === true || record.MDR_TF === 'TRUE' || record.MDR_TF === 'true') {
        demographicGroups[group].mdr++;
      }
    });
    
    // Calculate incidence rates per 1000 admissions and format for chart
    const incidenceData = Object.entries(demographicGroups)
      .map(([group, counts]) => ({
        category: group,
        total: counts.total,
        mdrCases: counts.mdr,
        incidenceRate: counts.total > 0 ? (counts.mdr / counts.total) * 1000 : 0
      }))
      .sort((a, b) => b.incidenceRate - a.incidenceRate);
    
    console.log(`Found MDR incidence data for ${incidenceData.length} ${groupBy} categories`);
    
    return c.json({
      success: true,
      data: {
        groupBy,
        incidenceRates: incidenceData,
        totalRecords: mdrRecords.length,
        totalMDRCases: incidenceData.reduce((sum, item) => sum + item.mdrCases, 0)
      },
      metadata: {
        filtersApplied: filters,
        timestamp: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Error in MDR incidence demographics endpoint:', error);
    return c.json({
      success: false,
      error: `Failed to fetch MDR incidence data: ${error.message}`
    }, 500);
  }
});

// MDR Bacteria Percentage of All Isolates endpoint
app.get("/make-server-2267887d/mdr-bacteria-all-isolates", async (c) => {
  try {
    console.log('=== MDR Bacteria All Isolates Endpoint Called ===');
    const url = new URL(c.req.url);
    
    // Extract all parameters as filters
    const filters = {};
    for (const [key, value] of url.searchParams.entries()) {
      filters[key] = decodeURIComponent(value);
    }
    
    console.log('Applied filters:', filters);
    
    // Target organisms for MDR calculation
    const targetOrganisms = ['sau', 'eco', 'spn', 'kpn', 'ent', 'efm', 'efa'];
    
    // Build query for target organisms with valid AST data
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, MDR_TF, VALID_AST')
      .not('VALID_AST', 'is', null)
      .eq('VALID_AST', true);
    
    // Filter for target organisms
    const organismFilters = targetOrganisms.map(org => `ORGANISM.ilike.${org}%`).join(',');
    query = query.or(organismFilters);
    
    // Apply additional filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      const upperKey = key.toUpperCase();
      if (allowedFilterColumns.includes(upperKey) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${upperKey} = ${value}`);
        query = query.eq(upperKey, value);
      }
    });
    
    const { data: isolateRecords, error } = await query;
    
    if (error) {
      console.error('Supabase query error:', error);
      return c.json({
        success: false,
        error: `Database query failed: ${error.message}`
      }, 500);
    }
    
    if (!isolateRecords || isolateRecords.length === 0) {
      return c.json({
        success: false,
        error: 'No isolates found with valid AST data'
      }, 404);
    }
    
    // Calculate MDR vs Non-MDR
    let mdrCount = 0;
    let totalValidAST = isolateRecords.length;
    
    isolateRecords.forEach(record => {
      if (record.MDR_TF === true || record.MDR_TF === 'TRUE' || record.MDR_TF === 'true') {
        mdrCount++;
      }
    });
    
    const mdrPercentage = totalValidAST > 0 ? (mdrCount / totalValidAST) * 100 : 0;
    const nonMdrCount = totalValidAST - mdrCount;
    const nonMdrPercentage = 100 - mdrPercentage;
    
    console.log(`MDR calculation: ${mdrCount}/${totalValidAST} (${mdrPercentage.toFixed(1)}%)`);
    
    return c.json({
      success: true,
      data: {
        totalIsolates: totalValidAST,
        mdrIsolates: mdrCount,
        nonMdrIsolates: nonMdrCount,
        mdrPercentage: parseFloat(mdrPercentage.toFixed(1)),
        nonMdrPercentage: parseFloat(nonMdrPercentage.toFixed(1)),
        donutData: [
          {
            name: 'MDR Bacteria',
            value: mdrCount,
            percentage: parseFloat(mdrPercentage.toFixed(1)),
            color: '#dc2626'
          },
          {
            name: 'Non-MDR Bacteria',
            value: nonMdrCount,
            percentage: parseFloat(nonMdrPercentage.toFixed(1)),
            color: '#16a34a'
          }
        ]
      },
      metadata: {
        calculation: '((MDR_TF === TRUE) / (VALID_AST === TRUE)) * 100',
        organisms: targetOrganisms,
        filtersApplied: filters,
        timestamp: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Error in MDR bacteria all isolates endpoint:', error);
    return c.json({
      success: false,
      error: `Failed to fetch MDR bacteria percentage: ${error.message}`
    }, 500);
  }
});

// MDR Bacteria Percentage of Resistant Isolates endpoint
app.get("/make-server-2267887d/mdr-bacteria-resistant-isolates", async (c) => {
  try {
    console.log('=== MDR Bacteria Resistant Isolates Endpoint Called ===');
    const url = new URL(c.req.url);
    
    // Extract all parameters as filters
    const filters = {};
    for (const [key, value] of url.searchParams.entries()) {
      filters[key] = decodeURIComponent(value);
    }
    
    console.log('Applied filters:', filters);
    
    // Target organisms for MDR calculation
    const targetOrganisms = ['sau', 'eco', 'spn', 'kpn', 'ent', 'efm', 'efa'];
    
    // Build query for target organisms with any resistance
    let query = supabase
      .from('AMR_HH')
      .select('ORGANISM, MDR_TF, ANY_R')
      .not('ANY_R', 'is', null)
      .eq('ANY_R', true);
    
    // Filter for target organisms
    const organismFilters = targetOrganisms.map(org => `ORGANISM.ilike.${org}%`).join(',');
    query = query.or(organismFilters);
    
    // Apply additional filters
    const allowedFilterColumns = ['SEX', 'AGE_CAT', 'PAT_TYPE', 'WARD', 'INSTITUT', 'DEPARTMENT', 'WARD_TYPE', 'SPEC_TYPE', 'LOCAL_SPEC', 'YEAR_SPEC', 'YEAR_REP'];
    Object.entries(filters).forEach(([key, value]) => {
      const upperKey = key.toUpperCase();
      if (allowedFilterColumns.includes(upperKey) && value && value !== 'no_filters') {
        console.log(`Applying filter: ${upperKey} = ${value}`);
        query = query.eq(upperKey, value);
      }
    });
    
    const { data: resistantRecords, error } = await query;
    
    if (error) {
      console.error('Supabase query error:', error);
      return c.json({
        success: false,
        error: `Database query failed: ${error.message}`
      }, 500);
    }
    
    if (!resistantRecords || resistantRecords.length === 0) {
      return c.json({
        success: false,
        error: 'No resistant isolates found'
      }, 404);
    }
    
    // Calculate MDR among resistant isolates
    let mdrCount = 0;
    let totalResistant = resistantRecords.length;
    
    resistantRecords.forEach(record => {
      if (record.MDR_TF === true || record.MDR_TF === 'TRUE' || record.MDR_TF === 'true') {
        mdrCount++;
      }
    });
    
    const mdrPercentage = totalResistant > 0 ? (mdrCount / totalResistant) * 100 : 0;
    const nonMdrCount = totalResistant - mdrCount;
    const nonMdrPercentage = 100 - mdrPercentage;
    
    console.log(`MDR among resistant calculation: ${mdrCount}/${totalResistant} (${mdrPercentage.toFixed(1)}%)`);
    
    return c.json({
      success: true,
      data: {
        totalResistantIsolates: totalResistant,
        mdrAmongResistant: mdrCount,
        nonMdrResistant: nonMdrCount,
        mdrPercentage: parseFloat(mdrPercentage.toFixed(1)),
        nonMdrPercentage: parseFloat(nonMdrPercentage.toFixed(1)),
        donutData: [
          {
            name: 'MDR (Multi-Drug Resistant)',
            value: mdrCount,
            percentage: parseFloat(mdrPercentage.toFixed(1)),
            color: '#dc2626'
          },
          {
            name: 'Non-MDR Resistant',
            value: nonMdrCount,
            percentage: parseFloat(nonMdrPercentage.toFixed(1)),
            color: '#f97316'
          }
        ]
      },
      metadata: {
        calculation: '((MDR_TF === TRUE) / (ANY_R === TRUE)) * 100',
        organisms: targetOrganisms,
        filtersApplied: filters,
        timestamp: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Error in MDR bacteria resistant isolates endpoint:', error);
    return c.json({
      success: false,
      error: `Failed to fetch MDR resistant bacteria percentage: ${error.message}`
    }, 500);
  }
});

// AMR Pathogen Resistance endpoint - calculates %R (ANY_R = TRUE) for all organisms
app.get("/make-server-2267887d/amr-pathogen-resistance", async (c) => {
  try {
    console.log('=== AMR Pathogen Resistance Endpoint Called ===');
    
    // Check if AMR_HH table exists by trying to access it
    const { data: tableCheck, error: tableError } = await supabase
      .from('AMR_HH')
      .select('*')
      .limit(1);
    
    if (tableError) {
      console.error('AMR_HH table not accessible:', tableError);
      throw new Error(`AMR_HH table not accessible: ${tableError.message}`);
    }
    
    console.log('AMR_HH table found and accessible');
    
    // First, get all unique organisms from the database
    const { data: uniqueOrganisms, error: organismError } = await supabase
      .from('AMR_HH')
      .select('ORGANISM')
      .not('ORGANISM', 'is', null)
      .not('VALID_AST', 'is', null)
      .eq('VALID_AST', true);
    
    if (organismError) {
      console.error('Error fetching unique organisms:', organismError);
      throw new Error(`Failed to fetch organisms: ${organismError.message}`);
    }
    
    // Get unique organism list
    const allOrganisms = [...new Set(uniqueOrganisms.map(row => row.ORGANISM))].filter(Boolean);
    console.log('Found organisms:', allOrganisms);
    
    const results = [];
    
    // Process each organism
    for (const organism of allOrganisms) {
      console.log(`Processing organism: ${organism}`);
      
      try {
        // Get total tested isolates for this organism with valid AST
        // Using the pattern from other working endpoints
        const { data: totalData, error: totalError } = await supabase
          .from('AMR_HH')
          .select('ORGANISM, VALID_AST')
          .eq('ORGANISM', organism)
          .not('VALID_AST', 'is', null)
          .eq('VALID_AST', true);
        
        if (totalError) {
          console.error(`Error fetching total tested for ${organism}:`, totalError);
          continue;
        }
        
        const totalTested = totalData ? totalData.length : 0;
        

        
        // Get resistant isolates for this organism (ANY_R = true)
        const { data: resistantData, error: resistantError } = await supabase
          .from('AMR_HH')
          .select('ORGANISM, VALID_AST, ANY_R')
          .eq('ORGANISM', organism)
          .not('VALID_AST', 'is', null)
          .eq('VALID_AST', true)
          .not('ANY_R', 'is', null)
          .eq('ANY_R', true);
        
        if (resistantError) {
          console.error(`Error fetching resistant isolates for ${organism}:`, resistantError);
          continue;
        }
        
        const resistantCount = resistantData ? resistantData.length : 0;
        
        console.log(`${organism}: ${resistantCount}/${totalTested} resistant`);
        
        results.push({
          organism,
          total_tested: totalTested,
          resistant_count: resistantCount
        });
        
      } catch (orgError) {
        console.error(`Error processing organism ${organism}:`, orgError);
        // Continue with other organisms even if one fails
      }
    }
    
    console.log('Pathogen resistance results:', results);
    
    return c.json({
      success: true,
      data: results,
      timestamp: new Date().toISOString(),
      dataSource: 'AMR_HH'
    });
    
  } catch (error) {
    console.error('Error in AMR pathogen resistance endpoint:', error);
    return c.json({
      success: false,
      error: `Failed to calculate pathogen resistance: ${error.message}`
    }, 500);
  }
});

Deno.serve(app.fetch);