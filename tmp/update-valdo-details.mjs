import dotenv from 'dotenv';
import pg from 'pg';
dotenv.config({quiet:true});
const client = new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:15000});
const accountNumbers = '03326871010021 (USD)\n03326871010011 (ZiG)';
const bankDetails = 'Account Name: Valdo Investments\nBank: CBZ\nBranch: Sapphire\nUSD Account: 03326871010021\nZiG Account: 03326871010011';
try {
  await client.connect();
  const result = await client.query(`UPDATE companies SET email=$1, bank_name=$2, account_name=$3, account_number=$4, branch_code=$5, bank_details=$6 WHERE id=166 AND name='Valdo Investments' RETURNING id,name,email,bank_name,account_name,account_number,branch_code,bank_details`, ['sales@vuemax.co.zw','CBZ','Valdo Investments',accountNumbers,'Sapphire',bankDetails]);
  if(result.rowCount !== 1) throw new Error('Expected exactly one company update');
  const saved = await client.query('SELECT email,bank_name,account_name,account_number,branch_code,bank_details FROM companies WHERE id=166');
  const row=saved.rows[0];
  if(row.email!=='sales@vuemax.co.zw' || row.account_number!==accountNumbers || row.bank_details!==bankDetails || row.bank_name!=='CBZ' || row.account_name!=='Valdo Investments' || row.branch_code!=='Sapphire') throw new Error('Verification failed');
  console.log(JSON.stringify({verified:row},null,2));
} catch(e) {console.error(e.message);process.exitCode=1;} finally {await client.end();}
