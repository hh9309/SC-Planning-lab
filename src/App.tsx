/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Layout } from './components/Layout';
import { PlanningProvider, usePlanning } from './context/PlanningContext';
import { Module01Model } from './modules/Module01Model';
import { Module02Cases } from './modules/Module02Cases';
import { Module03Demand } from './modules/Module03Demand';
import { Module04Supply } from './modules/Module04Supply';
import { Module05Production } from './modules/Module05Production';
import { Module06Inventory } from './modules/Module06Inventory';
import { Module07Sop } from './modules/Module07Sop';
import { Module08Rolling } from './modules/Module08Rolling';
import { Module09Scenarios } from './modules/Module09Scenarios';
import { Module10PythonAi } from './modules/Module10PythonAi';
import { Module11Report } from './modules/Module11Report';

const ActiveModuleView: React.FC = () => {
  const { activeModule } = usePlanning();

  switch (activeModule) {
    case '01-model':
      return <Module01Model />;
    case '02-cases':
      return <Module02Cases />;
    case '03-demand':
      return <Module03Demand />;
    case '04-supply':
      return <Module04Supply />;
    case '05-production':
      return <Module05Production />;
    case '06-inventory':
      return <Module06Inventory />;
    case '07-sop':
      return <Module07Sop />;
    case '08-rolling':
      return <Module08Rolling />;
    case '09-scenarios':
      return <Module09Scenarios />;
    case '10-python-ai':
      return <Module10PythonAi />;
    case '11-report':
      return <Module11Report />;
    default:
      return <Module02Cases />;
  }
};

export default function App() {
  return (
    <PlanningProvider>
      <Layout>
        <ActiveModuleView />
      </Layout>
    </PlanningProvider>
  );
}
