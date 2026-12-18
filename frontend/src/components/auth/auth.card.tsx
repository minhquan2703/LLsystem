'use client';

import { ArrowLeftOutlined } from '@ant-design/icons';
import { Card, Col, Row, Typography } from 'antd';
import Link from 'next/link';

export default function AuthCard({ title, footer, children }: { title: string; footer?: React.ReactNode; children: React.ReactNode }) {
    return (
        <Row justify="center" style={{ padding: '32px 12px' }}>
            <Col xs={24} sm={18} md={14} lg={9} xl={7}>
                <Card>
                    <Typography.Title level={3} style={{ marginTop: 0 }}>{title}</Typography.Title>
                    {children}
                    {footer && <div style={{ textAlign: 'center', marginTop: 8 }}>{footer}</div>}
                </Card>
                <div style={{ marginTop: 12 }}>
                    <Link href="/"><ArrowLeftOutlined /> Trang chủ</Link>
                </div>
            </Col>
        </Row>
    );
}
